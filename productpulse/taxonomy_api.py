from collections.abc import Callable, Iterable
from datetime import datetime, timedelta
from hashlib import sha256
from itertools import batched
import re
import sqlite3
from typing import Annotated, Literal
import uuid

from fastapi import APIRouter, Depends, Header, Path, Query, Request
from pydantic import AfterValidator, Field, StrictBool, ValidationError, model_validator
from sqlalchemy import func, select, text
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.orm import Session

from productpulse.api_common import ApiError, page_meta, request_id, safe_audit
from productpulse.api_schemas import PageMeta, StrictModel
from productpulse.auth_api import AuthContext, get_auth_context, require_admin_context, require_admin_role
from productpulse.models import (
    LogicalDefect, SessionRecord, TaxonomyCategory, TaxonomyCommandResult, TaxonomyIssueCode,
    TaxonomyVersion, TaxonomyVersionApproval, User,
)
from productpulse.security.sessions import IDLE_SECONDS, bearer_hash, parse_utc, utc_now, utc_text, valid_session_csrf
from productpulse.taxonomy_content import canonical_taxonomy_content, read_taxonomy_contents, taxonomy_content_digest


router = APIRouter(prefix="/admin/taxonomies", tags=["Administration"])
CREATE_TAXONOMY = "CREATE_TAXONOMY"
ACTIVATE_TAXONOMY = "ACTIVATE_TAXONOMY"
TAXONOMY_ADMIN_ACCESS = "ADMIN_TAXONOMY"
TaxonomyState = Literal["DRAFT", "ACTIVE", "RETIRED"]
CategoryKind = Literal["DEFECT", "NO_DEFECT", "UNCERTAIN"]
TaxonomyVersionPath = Annotated[str, Path(min_length=1, max_length=200)]
TaxonomyCommandKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=200)]
OTHER_DEFECT = "other_product_defect"


def _validate_text(value: str) -> str:
    if not value.strip() or "\0" in value:
        raise ValueError("Taxonomy fields require nonblank text without NUL characters")
    value.encode("utf-8")
    return value


CategoryCode = Annotated[str, Field(min_length=1, max_length=100), AfterValidator(_validate_text)]


class CategoryContent(StrictModel):
    category_code: str
    display_name: str
    category_kind: CategoryKind


class IssueContent(StrictModel):
    category_code: str
    specific_issue_code: str
    logical_defect_id: str
    display_name: str
    meaning_description: str
    active: StrictBool = True


class DraftCategory(CategoryContent):
    category_code: CategoryCode
    display_name: Annotated[str, Field(min_length=1, max_length=200), AfterValidator(_validate_text)]


class DraftIssue(IssueContent):
    category_code: CategoryCode
    specific_issue_code: Annotated[str, Field(min_length=1, pattern=r"^[a-z0-9_]+$")]
    logical_defect_id: Annotated[str, AfterValidator(_validate_text)]
    display_name: Annotated[str, AfterValidator(_validate_text)]
    meaning_description: Annotated[str, AfterValidator(_validate_text)]


class CreateTaxonomyRequest(StrictModel):
    version_label: Annotated[str, Field(min_length=1, max_length=100), AfterValidator(_validate_text)]
    categories: list[DraftCategory] = Field(min_length=1)
    issue_codes: list[DraftIssue]

    @model_validator(mode="after")
    def validate_mappings(self):
        categories = {row.category_code: row.category_kind for row in self.categories}
        if len(categories) != len(self.categories):
            raise ValueError("Category codes must be unique in a taxonomy version")
        if OTHER_DEFECT in categories and categories[OTHER_DEFECT] != "DEFECT":
            raise ValueError("Other product defect must be a defect category")
        if len({row.specific_issue_code for row in self.issue_codes}) != len(self.issue_codes):
            raise ValueError("Specific issue codes must be unique in a taxonomy version")

        meanings: dict[str, str] = {}
        for row in self.issue_codes:
            if categories.get(row.category_code) != "DEFECT" or row.category_code == OTHER_DEFECT:
                raise ValueError("Specific issues require an eligible defect category in this version")
            if meanings.setdefault(row.logical_defect_id, row.meaning_description) != row.meaning_description:
                raise ValueError("One logical defect identity must retain one meaning")
        return self


class TaxonomyOwnerApproval(StrictModel):
    approval_reference: str = Field(min_length=1)
    approved_at: str


def validate_taxonomy_approval(approval_reference: str, approved_at: str) -> TaxonomyOwnerApproval:
    utc_pattern = r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,3})?(?:Z|\+00:00)"
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,199}", approval_reference):
        raise ValueError("Enter a safe opaque approval reference.")
    time_error = "Enter a valid UTC approval time at millisecond precision or coarser."
    if not re.fullmatch(utc_pattern, approved_at):
        raise ValueError(time_error)
    try:
        normalized_time = utc_text(datetime.fromisoformat(approved_at))
    except ValueError:
        raise ValueError(time_error) from None
    return TaxonomyOwnerApproval(approval_reference=approval_reference, approved_at=normalized_time)


class TaxonomyVersionResponse(StrictModel):
    taxonomy_version_id: str
    version_label: str
    state: TaxonomyState
    created_by: str
    created_at: str
    activated_at: str | None = None
    retired_at: str | None = None
    categories: list[CategoryContent]
    issue_codes: list[IssueContent]
    content_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    owner_approval: TaxonomyOwnerApproval | None


class TaxonomyVersionPage(StrictModel):
    items: list[TaxonomyVersionResponse]
    page: PageMeta


def taxonomy_command_key_sha256(key: str) -> str:
    if any(ord(character) < 0x20 or ord(character) == 0x7F for character in key):
        raise ApiError(422, "INVALID_IDEMPOTENCY_KEY", "The Idempotency-Key header is invalid.", "Validation failed")
    return sha256(key.encode("utf-8")).hexdigest()


def get_taxonomy_admin_context(context: AuthContext = Depends(get_auth_context)) -> AuthContext:
    return require_admin_context(context, action=TAXONOMY_ADMIN_ACCESS)


def verify_taxonomy_write_access(
    db: Session,
    *,
    actor_user_id: str,
    session_id: str,
    bearer: str,
    csrf_token: str | None,
    request_id_value: str,
) -> None:
    """Revalidate under the write lock before command reads or writes. A role denial commits only its audit."""
    current = db.execute(
        select(
            User.status, User.role, User.must_change_password, SessionRecord.revoked_at,
            SessionRecord.created_at, SessionRecord.last_seen_at, SessionRecord.expires_at,
        )
        .select_from(SessionRecord)
        .join(User, User.user_id == SessionRecord.user_id)
        .where(
            SessionRecord.session_id == session_id,
            SessionRecord.user_id == actor_user_id,
            SessionRecord.token_hash == bearer_hash(bearer),
        )
    ).one_or_none()
    if current is None or current.revoked_at is not None or current.status != "ACTIVE":
        raise ApiError(401, "SESSION_INVALID", "Sign in to continue.", "Authentication required")

    now = utc_now()
    last_seen = parse_utc(current.last_seen_at or current.created_at)
    if now >= parse_utc(current.expires_at) or now >= last_seen + timedelta(seconds=IDLE_SECONDS):
        raise ApiError(401, "SESSION_EXPIRED", "Your session has expired. Sign in again.", "Authentication required")
    require_admin_role(
        db, action=TAXONOMY_ADMIN_ACCESS, actor_user_id=actor_user_id, role=current.role,
        must_change_password=current.must_change_password, request_id_value=request_id_value,
    )
    if csrf_token is None or not csrf_token.isascii() or not valid_session_csrf(bearer, csrf_token):
        raise ApiError(403, "CSRF_INVALID", "The request could not be verified.", "Request denied")


def _read_response(
    version: TaxonomyVersion,
    content: dict[str, object],
    approval: TaxonomyOwnerApproval | None,
) -> TaxonomyVersionResponse:
    return TaxonomyVersionResponse(
        taxonomy_version_id=version.taxonomy_version_id,
        state=version.state,
        created_by=version.created_by,
        created_at=version.created_at,
        activated_at=version.activated_at,
        retired_at=version.retired_at,
        content_sha256=version.content_sha256,
        owner_approval=approval,
        **content,
    )


def _approval_response(approval: TaxonomyVersionApproval | None) -> TaxonomyOwnerApproval | None:
    if approval is None:
        return None
    try:
        return validate_taxonomy_approval(approval.approval_reference, approval.approved_at)
    except ValueError:
        return None


def _versions_response(db: Session, versions: Iterable[TaxonomyVersion]) -> list[TaxonomyVersionResponse]:
    versions = list(versions)
    if not versions:
        return []
    contents = read_taxonomy_contents(db.connection(), {row.taxonomy_version_id: row.version_label for row in versions})
    approvals = {
        row.content_sha256: row for row in db.scalars(
            select(TaxonomyVersionApproval).where(TaxonomyVersionApproval.content_sha256.in_([version.content_sha256 for version in versions]))
        )
    }
    results = []
    for row in versions:
        content = contents[row.taxonomy_version_id]
        approval = None
        if taxonomy_content_digest(content) == row.content_sha256:
            approval = _approval_response(approvals.get(row.content_sha256))
        results.append(_read_response(row, content, approval))
    return results


def get_taxonomy_version(db: Session, taxonomy_version_id: str) -> TaxonomyVersion:
    version = db.get(TaxonomyVersion, taxonomy_version_id)
    if version is None:
        raise ApiError(404, "TAXONOMY_NOT_FOUND", "The requested taxonomy version was not found.", "Not found")
    return version


def verify_saved_taxonomy_content(db: Session, version: TaxonomyVersion) -> dict[str, object]:
    version_id = version.taxonomy_version_id
    content = read_taxonomy_contents(db.connection(), {version_id: version.version_label})[version_id]
    try:
        saved = CreateTaxonomyRequest.model_validate(content)
        missing_defects = _new_logical_defects(db, saved.issue_codes)
    except (ValidationError, ApiError):
        raise ApiError(409, "TAXONOMY_INVALID_CONTENT", "The saved taxonomy content is invalid.", "Conflict") from None
    issue_count = db.scalar(select(func.count()).select_from(TaxonomyIssueCode).where(TaxonomyIssueCode.taxonomy_version_id == version_id))
    if missing_defects or issue_count != len(saved.issue_codes):
        raise ApiError(409, "TAXONOMY_INVALID_CONTENT", "The saved taxonomy mappings are incomplete.", "Conflict")
    if taxonomy_content_digest(content) != version.content_sha256:
        raise ApiError(409, "TAXONOMY_INVALID_CONTENT", "The saved taxonomy content does not match its digest.", "Conflict")
    return content


@router.get("", operation_id="listTaxonomies", response_model=TaxonomyVersionPage)
def list_taxonomies(
    state: TaxonomyState | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    context: AuthContext = Depends(get_taxonomy_admin_context),
) -> TaxonomyVersionPage:
    db = context.db
    db.execute(text("BEGIN"))
    filters = (TaxonomyVersion.state == state,) if state is not None else ()
    total = db.scalar(select(func.count()).select_from(TaxonomyVersion).where(*filters))
    versions = db.scalars(
        select(TaxonomyVersion)
        .where(*filters)
        .order_by(TaxonomyVersion.created_at.desc(), TaxonomyVersion.taxonomy_version_id.desc())
        .offset(min((page - 1) * page_size, total))
        .limit(page_size)
    )
    return TaxonomyVersionPage(items=_versions_response(db, versions), page=PageMeta(**page_meta(page, page_size, total)))


@router.get("/{taxonomy_version_id}", operation_id="getTaxonomyVersion", response_model=TaxonomyVersionResponse)
def get_taxonomy(
    taxonomy_version_id: TaxonomyVersionPath,
    context: AuthContext = Depends(get_taxonomy_admin_context),
) -> TaxonomyVersionResponse:
    db = context.db
    db.execute(text("BEGIN"))
    version = get_taxonomy_version(db, taxonomy_version_id)
    return _versions_response(db, [version])[0]


def _new_logical_defects(db: Session, issues: list[DraftIssue]) -> dict[str, str]:
    requested_codes = {row.specific_issue_code: row.logical_defect_id for row in issues}
    for codes in batched(requested_codes, 500):
        prior_codes = db.execute(
            select(TaxonomyIssueCode.specific_issue_code, TaxonomyIssueCode.logical_defect_id).distinct()
            .where(TaxonomyIssueCode.specific_issue_code.in_(codes))
        )
        for code, saved_identity in prior_codes:
            if requested_codes[code] != saved_identity:
                raise ApiError(422, "ISSUE_IDENTITY_MISMATCH", "An existing issue code must keep its logical defect identity.", "Validation failed")

    meanings = {row.logical_defect_id: row.meaning_description for row in issues}
    for identities in batched(tuple(meanings), 500):
        saved_defects = db.execute(
            select(LogicalDefect.logical_defect_id, LogicalDefect.meaning_description)
            .where(LogicalDefect.logical_defect_id.in_(identities))
        )
        for identity, saved_meaning in saved_defects:
            if meanings.pop(identity) != saved_meaning:
                raise ApiError(422, "DEFECT_MEANING_MISMATCH", "An existing logical defect identity must keep its meaning.", "Validation failed")
    return meanings


def _create_draft(
    db: Session,
    actor: str,
    body: CreateTaxonomyRequest,
    key_sha256: str,
    content: dict[str, object],
    digest: str,
    request_id_value: str,
) -> TaxonomyVersionResponse:
    previous = db.get(TaxonomyCommandResult, (actor, CREATE_TAXONOMY, key_sha256))
    if previous is not None:
        if previous.request_sha256 != digest:
            raise ApiError(409, "IDEMPOTENCY_CONFLICT", "The Idempotency-Key was already used for a different request.", "Conflict")
        return TaxonomyVersionResponse.model_validate_json(previous.response_text)
    if db.scalar(select(TaxonomyVersion.taxonomy_version_id).where(TaxonomyVersion.version_label == body.version_label)) is not None:
        raise ApiError(409, "TAXONOMY_LABEL_EXISTS", "The taxonomy version label is already in use.", "Conflict")

    new_defects = _new_logical_defects(db, body.issue_codes)
    now = utc_text()
    version_id = f"tax_{uuid.uuid4().hex}"
    version = TaxonomyVersion(
        taxonomy_version_id=version_id, version_label=body.version_label, content_sha256=digest,
        state="DRAFT", created_by=actor, created_at=now,
    )
    # Publish the parent after its contents so the database can reject later additions.
    db.execute(text("PRAGMA defer_foreign_keys=ON"))
    db.add_all(
        LogicalDefect(logical_defect_id=identity, meaning_description=meaning, created_by=actor, created_at=now)
        for identity, meaning in new_defects.items()
    )
    db.flush()
    db.add_all(TaxonomyCategory(taxonomy_version_id=version_id, **row.model_dump()) for row in body.categories)
    db.flush()
    db.add_all(
        TaxonomyIssueCode(taxonomy_version_id=version_id, **row.model_dump(exclude={"meaning_description"}))
        for row in body.issue_codes
    )
    db.flush()
    db.add(version)
    db.flush()
    result = _read_response(version, content, None)
    db.add(TaxonomyCommandResult(
        actor_user_id=actor, operation=CREATE_TAXONOMY, key_sha256=key_sha256,
        request_sha256=digest, taxonomy_version_id=version_id, response_text=result.model_dump_json(),
    ))
    safe_audit(
        db, action="TAXONOMY_DRAFT_CREATED", resource_type="TAXONOMY_VERSION", resource_id=version_id,
        actor_user_id=actor, after={"state": "DRAFT", "content_sha256": digest}, request_id_value=request_id_value,
    )
    return result


@router.post("", operation_id="createTaxonomyVersion", response_model=TaxonomyVersionResponse, status_code=201)
def create_taxonomy(
    body: CreateTaxonomyRequest,
    request: Request,
    idempotency_key: TaxonomyCommandKey,
    csrf_token: str | None = Header(default=None, alias="X-CSRF-Token"),
    context: AuthContext = Depends(get_taxonomy_admin_context),
) -> TaxonomyVersionResponse:
    key_sha256 = taxonomy_command_key_sha256(idempotency_key)
    content = canonical_taxonomy_content(
        body.version_label, (row.model_dump() for row in body.categories), (row.model_dump() for row in body.issue_codes),
    )
    digest = taxonomy_content_digest(content)
    return _run_taxonomy_write(
        context, csrf_token, request_id(request),
        lambda db, actor, request_id_value: _create_draft(db, actor, body, key_sha256, content, digest, request_id_value),
    )


def _run_taxonomy_write(
    context: AuthContext,
    csrf_token: str | None,
    request_id_value: str,
    command: Callable[[Session, str, str], TaxonomyVersionResponse],
) -> TaxonomyVersionResponse:
    db = context.db
    actor = context.user.user_id
    session_id = context.session.session_id
    for attempt in range(3):
        try:
            db.execute(text("BEGIN IMMEDIATE"))
            verify_taxonomy_write_access(
                db, actor_user_id=actor, session_id=session_id, bearer=context.bearer, csrf_token=csrf_token,
                request_id_value=request_id_value,
            )
            result = command(db, actor, request_id_value)
            db.commit()
            return result
        except SQLAlchemyError as error:
            db.rollback()
            if isinstance(error, OperationalError):
                sqlite_code = getattr(error.orig, "sqlite_errorcode", 0)
                if sqlite_code & 0xFF == sqlite3.SQLITE_BUSY and attempt < 2:
                    continue
            raise ApiError(
                500, "INTERNAL_ERROR", "The request could not be completed.", "Internal server error",
                {"Content-Type": "application/problem+json"},
            ) from None
        except Exception:
            db.rollback()
            raise


def _activate_taxonomy(
    db: Session,
    actor: str,
    taxonomy_version_id: str,
    key_sha256: str,
    request_id_value: str,
) -> TaxonomyVersionResponse:
    request_sha256 = sha256(taxonomy_version_id.encode("utf-8")).hexdigest()
    previous_command = db.get(TaxonomyCommandResult, (actor, ACTIVATE_TAXONOMY, key_sha256))
    if previous_command is not None:
        if previous_command.request_sha256 != request_sha256:
            raise ApiError(409, "IDEMPOTENCY_CONFLICT", "The Idempotency-Key was already used for a different request.", "Conflict")
        return TaxonomyVersionResponse.model_validate_json(previous_command.response_text)

    target = get_taxonomy_version(db, taxonomy_version_id)
    if target.state != "DRAFT":
        raise ApiError(409, "TAXONOMY_NOT_DRAFT", "Only a draft taxonomy version can be activated.", "Conflict")
    content = verify_saved_taxonomy_content(db, target)
    approval = _approval_response(db.get(TaxonomyVersionApproval, target.content_sha256))
    if approval is None:
        raise ApiError(409, "TAXONOMY_APPROVAL_REQUIRED", "The saved taxonomy requires matching Product Owner approval.", "Conflict")

    previous_active = db.scalars(select(TaxonomyVersion).where(TaxonomyVersion.state == "ACTIVE")).one_or_none()
    previous_id = previous_active.taxonomy_version_id if previous_active is not None else None
    activated_at = utc_text()
    if previous_active is not None:
        previous_active.state = "RETIRED"
        previous_active.retired_at = activated_at
        # Remove the current row from the partial unique index before adding the target.
        db.flush()

    target.state = "ACTIVE"
    target.activated_at = activated_at
    result = _read_response(target, content, approval)
    db.add(TaxonomyCommandResult(
        actor_user_id=actor, operation=ACTIVATE_TAXONOMY, key_sha256=key_sha256,
        request_sha256=request_sha256, taxonomy_version_id=taxonomy_version_id, response_text=result.model_dump_json(),
    ))
    safe_audit(
        db, action="TAXONOMY_ACTIVATED", resource_type="TAXONOMY_VERSION", resource_id=taxonomy_version_id,
        actor_user_id=actor, request_id_value=request_id_value,
        before={"state": "DRAFT", "previous_active_version_id": previous_id, "previous_state": "ACTIVE" if previous_id else None},
        after={
            "state": "ACTIVE", "previous_active_version_id": previous_id, "previous_state": "RETIRED" if previous_id else None,
            "content_sha256": target.content_sha256, **approval.model_dump(),
        },
    )
    return result


@router.post("/{taxonomy_version_id}/activate", operation_id="activateTaxonomyVersion", response_model=TaxonomyVersionResponse)
def activate_taxonomy(
    taxonomy_version_id: TaxonomyVersionPath,
    request: Request,
    idempotency_key: TaxonomyCommandKey,
    csrf_token: str | None = Header(default=None, alias="X-CSRF-Token"),
    context: AuthContext = Depends(get_taxonomy_admin_context),
) -> TaxonomyVersionResponse:
    key_sha256 = taxonomy_command_key_sha256(idempotency_key)
    return _run_taxonomy_write(
        context, csrf_token, request_id(request),
        lambda db, actor, request_id_value: _activate_taxonomy(db, actor, taxonomy_version_id, key_sha256, request_id_value),
    )
