import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  Checkbox,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Table,
  TableBody,
  TableContainer,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  useMediaQuery,
} from "@mui/material";

import { useAuth } from "./auth";
import { apiFetch } from "./api";
import { ActionButton } from "./components/ui/ActionButton";
import { JobIdentifierLink } from "./components/ui/JobIdentifierLink";
import { RefreshIcon, useAnnounce, visuallyHiddenStyle } from "./components/ui/AccessibilityFoundation";
import { StatusBadge } from "./components/ui/StatusBadge";
import { DisabledControlReason } from "./components/ui/DisabledControlReason";

type UploadKind = "REVIEWS" | "RETURNS" | "PRODUCT_REFERENCE" | "SUPPLIER_REFERENCE" | "BATCH_REFERENCE";
type ReferenceOutcome = {
  reference_type: "PRODUCT" | "SUPPLIER" | "BATCH";
  source_identifier: string | null;
  outcome: "CREATE_ON_CONFIRM" | "REUSE" | "LINKAGE_PENDING" | "CONFLICT";
  reason_code: string;
};
type PreviewRow = {
  row_number: number;
  row_status: string;
  source_type?: string;
  source_record_id?: string;
  rejection_codes: string[];
  rejection_detail?: string;
  reference_outcomes: ReferenceOutcome[];
};
type Preview = {
  preview_id: string;
  upload_kind: UploadKind;
  original_filename: string;
  file_size_bytes: number;
  verified_sha256: string;
  parser_contract_version: string;
  state: string;
  local_demo_eligible: boolean;
  counts: {
    total_rows: number;
    accepted_rows: number;
    rejected_rows: number;
    duplicate_noop_rows: number;
    conflict_rows: number;
  };
  rejection_report?: { available: boolean; href?: string | null; content_type?: string | null };
};
type ProcessingMode = "HISTORICAL_BATCH" | "INCREMENTAL_RESPONSES" | "LOCAL_DEMO" | "LOCAL_HYBRID";
type IngestionJob = {
  job_id: string;
  status: string;
  processing_mode: ProcessingMode | null;
  counts: { persisted_feedback: number };
};
type RetryEligibility = { eligible: boolean; reason_code: string };
type AdminIngestionJob = {
  job_id: string;
  preview_id: string;
  status: string;
  processing_mode: ProcessingMode | null;
  created_at: string;
  started_at?: string | null;
  completed_at?: string | null;
  counts: {
    total_rows: number;
    accepted_rows: number;
    rejected_rows: number;
    persisted_feedback: number;
  };
  retry_eligibility: RetryEligibility;
  last_error_code?: string | null;
  rejection_report?: { available: boolean; href?: string | null };
  upload_kind?: UploadKind;
};

const TARGETS: Record<UploadKind, { required: string[]; optional: string[] }> = {
  REVIEWS: {
    required: ["review_id", "product_id", "supplier_id", "batch_id", "review_timestamp", "review_text"],
    optional: ["rating", "source", "product_name", "category", "supplier_name"],
  },
  RETURNS: {
    required: ["return_id", "product_id", "supplier_id", "batch_id", "return_timestamp", "return_reason"],
    optional: ["return_quantity", "return_category", "product_name", "category", "supplier_name"],
  },
  PRODUCT_REFERENCE: { required: ["product_id"], optional: ["name", "category"] },
  SUPPLIER_REFERENCE: { required: ["supplier_id"], optional: ["name"] },
  BATCH_REFERENCE: { required: ["batch_id", "product_id", "supplier_id"], optional: [] },
};

const KINDS: Array<{ value: UploadKind; label: string }> = [
  { value: "REVIEWS", label: "Reviews" },
  { value: "RETURNS", label: "Returns" },
  { value: "PRODUCT_REFERENCE", label: "Product reference" },
  { value: "SUPPLIER_REFERENCE", label: "Supplier reference" },
  { value: "BATCH_REFERENCE", label: "Batch reference" },
];

function needsProcessingMode(uploadKind: UploadKind): boolean {
  return uploadKind === "REVIEWS" || uploadKind === "RETURNS";
}

function processingModeLabel(mode: ProcessingMode | null | ""): string {
  if (mode === "LOCAL_DEMO") return "Local Classification";
  if (mode === "LOCAL_HYBRID") return "Local Hybrid Classification";
  if (mode === "HISTORICAL_BATCH") return "Historical batch";
  if (mode === "INCREMENTAL_RESPONSES") return "Incremental responses";
  return "Not applicable";
}

function stateLabel(state: string): string {
  return state.replaceAll("_", " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase());
}

function uploadKindLabel(kind: UploadKind | undefined): string {
  return KINDS.find((item) => item.value === kind)?.label ?? "Unknown CSV type";
}

function ingestionStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    QUEUED: "Queued",
    RUNNING: "In progress",
    COMPLETED: "Completed",
    PARTIAL: "Partially completed",
    FAILED: "Failed",
  };
  return labels[status] ?? "Status unavailable";
}

const RETRY_REASON_COPY: Record<string, { label: string; nextStep: string }> = {
  ELIGIBLE: { label: "Retry available", nextStep: "Select Retry to ask the server to check eligibility again." },
  NOT_FAILED: { label: "No retry needed", nextStep: "Review the current status before taking action." },
  WORK_IN_PROGRESS: { label: "Still processing", nextStep: "Refresh Processing History after processing completes." },
  NO_RETRYABLE_WORK: { label: "No retryable work", nextStep: "Review the preview outcomes and rejection report, if available." },
  BLOCKING_CAUSE_UNRESOLVED: { label: "A blocking cause remains", nextStep: "Review the job details and contact support before taking action." },
  RETRY_POLICY_BLOCKED: { label: "Retry limit reached", nextStep: "Review the error details and contact support for next steps." },
  PERMANENT_FAILURE: { label: "Not retryable", nextStep: "Review the preview outcomes and rejection report, if available, before taking further action." },
  OUTCOME_UNKNOWN: { label: "Outcome is unknown", nextStep: "Do not retry. Review the job details before taking action." },
  NOT_RETRYABLE: { label: "Not retryable", nextStep: "Review the job details and contact support for next steps." },
};

function retryReasonCopy(reasonCode: string): { label: string; nextStep: string } {
  return RETRY_REASON_COPY[reasonCode] ?? {
    label: "Eligibility unavailable",
    nextStep: "Review technical details and contact support for next steps.",
  };
}

function formatHistoryTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const timestamp = new Date(value);
  if (!Number.isFinite(timestamp.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(timestamp);
}

function formatBytes(size: number): string {
  return `${new Intl.NumberFormat("en").format(size)} ${size === 1 ? "byte" : "bytes"}`;
}

function parseFirstCsvRecord(source: string): string[] {
  const text = source.startsWith("\ufeff") ? source.slice(1) : source;
  const values: string[] = [];
  let value = "";
  let quoted = false;
  let atFieldStart = true;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        value += character;
      }
      continue;
    }
    if (character === '"' && atFieldStart) {
      quoted = true;
      atFieldStart = false;
    } else if (character === ",") {
      values.push(value);
      value = "";
      atFieldStart = true;
    } else if (character === "\r" || character === "\n") {
      values.push(value);
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      return values;
    } else {
      value += character;
      atFieldStart = false;
    }
  }
  if (quoted) throw new Error("The CSV header contains an unclosed quoted value.");
  values.push(value);
  return values;
}

async function readCsvHeader(file: File): Promise<string[]> {
  const chunkSize = 4096;
  const headerChunks: Uint8Array[] = [];
  let headerLength = 0;
  let offset = 0;
  let quoted = false;
  let atFieldStart = true;
  let skipEscapedQuoteAtNextChunkStart = false;
  let recordEnded = false;

  while (offset < file.size && !recordEnded) {
    const length = Math.min(chunkSize, file.size - offset);
    const bytes = new Uint8Array(await file.slice(offset, offset + length + (offset + length < file.size ? 1 : 0)).arrayBuffer());
    let consumed = 0;
    let index = skipEscapedQuoteAtNextChunkStart ? 1 : 0;
    skipEscapedQuoteAtNextChunkStart = false;

    // A UTF-8 BOM belongs to the header but is not a CSV field character.
    if (offset === 0 && bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      index = 3;
    }

    for (; index < length; index += 1) {
      const byte = bytes[index];
      if (quoted) {
        if (byte === 34) {
          if (index + 1 < length && bytes[index + 1] === 34) {
            index += 1;
          } else if (index + 1 === length && bytes[index + 1] === 34) {
            skipEscapedQuoteAtNextChunkStart = true;
          } else {
            quoted = false;
          }
        }
      } else if (byte === 34 && atFieldStart) {
        quoted = true;
        atFieldStart = false;
      } else if (byte === 44) {
        atFieldStart = true;
      } else if (byte === 10 || byte === 13) {
        recordEnded = true;
        consumed = index + 1;
        break;
      } else {
        atFieldStart = false;
      }
      consumed = index + 1;
    }

    if (!recordEnded && consumed < length) consumed = length;
    if (consumed > 0) {
      const headerPart = bytes.slice(0, consumed);
      headerChunks.push(headerPart);
      headerLength += headerPart.length;
    }
    offset += length;
  }

  const headerBytes = new Uint8Array(headerLength);
  let outputOffset = 0;
  for (const chunk of headerChunks) {
    headerBytes.set(chunk, outputOffset);
    outputOffset += chunk.length;
  }
  return parseFirstCsvRecord(new TextDecoder("utf-8", { fatal: true }).decode(headerBytes));
}

async function safeProblem(response: Response): Promise<string> {
  try {
    const problem = (await response.json()) as { detail?: string };
    if (problem.detail) return problem.detail;
  } catch {
    // Use the generic message below for non-JSON responses.
  }
  return "The upload could not be completed. Check the file and try again.";
}

export function AdminIngestion() {
  const { csrfToken } = useAuth();
  const isNarrow = useMediaQuery("(max-width: 767.95px)");
  const announce = useAnnounce();
  const [kind, setKind] = useState<UploadKind>("REVIEWS");
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mappings, setMappings] = useState<string[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [processingMode, setProcessingMode] = useState<ProcessingMode | "">("");
  const [syntheticDataAcknowledged, setSyntheticDataAcknowledged] = useState(false);
  const [confirmationKey, setConfirmationKey] = useState("");
  const [confirmedJob, setConfirmedJob] = useState<IngestionJob | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [jobs, setJobs] = useState<AdminIngestionJob[]>([]);
  const [jobsError, setJobsError] = useState("");
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobsPage, setJobsPage] = useState(1);
  const [jobsTotalPages, setJobsTotalPages] = useState(1);
  const [retryingJobId, setRetryingJobId] = useState("");
  const [jobMessage, setJobMessage] = useState("");
  const [recoveryRunIds, setRecoveryRunIds] = useState<Record<string, string>>({});
  const [fileDragActive, setFileDragActive] = useState(false);
  const [resourcesExpanded, setResourcesExpanded] = useState(false);
  const [technicalDetailsOpen, setTechnicalDetailsOpen] = useState<Set<string>>(() => new Set());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const retryKeys = useRef<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const activeStep = confirmedJob ? 4 : preview ? 3 : loading && file ? 2 : file ? 1 : 0;

  const required = TARGETS[kind].required;
  const choices = [...required, ...TARGETS[kind].optional, "IGNORE"];
  const mappingValid = useMemo(() => {
    const assigned = mappings.filter((target) => target && target !== "IGNORE");
    return mappings.length === headers.length && required.every((target) => assigned.filter((value) => value === target).length === 1)
      && new Set(assigned).size === assigned.length && mappings.every(Boolean);
  }, [headers.length, mappings, required]);

  async function loadJobs(requestedPage = jobsPage) {
    setJobsLoading(true);
    setJobsError("");
    try {
      const response = await apiFetch(`/admin/ingestion/jobs?page=${requestedPage}&page_size=50`, { credentials: "include" });
      if (!response.ok) throw new Error(await safeProblem(response));
      const result = (await response.json()) as {
        items: AdminIngestionJob[];
        page?: { page: number; total_pages: number };
      };
      const enriched = await Promise.all(result.items.map(async (job) => {
        try {
          const previewResponse = await apiFetch(`/admin/ingestion/previews/${encodeURIComponent(job.preview_id)}`, {
            credentials: "include",
          });
          if (!previewResponse.ok) return job;
          const preview = (await previewResponse.json()) as { upload_kind?: UploadKind };
          return { ...job, upload_kind: preview.upload_kind };
        } catch {
          return job;
        }
      }));
      setJobs(enriched);
      setJobsPage(result.page?.page ?? requestedPage);
      setJobsTotalPages(result.page?.total_pages ?? 1);
    } catch (cause) {
      setJobsError(cause instanceof Error ? cause.message : "Ingestion job status could not be loaded.");
    } finally {
      setJobsLoading(false);
    }
  }

  useEffect(() => {
    void loadJobs();
  }, [csrfToken]);

  async function retryJob(jobId: string) {
    if (!csrfToken) return;
    const key = retryKeys.current[jobId] ?? crypto.randomUUID();
    retryKeys.current[jobId] = key;
    setRetryingJobId(jobId);
    setJobMessage("");
    try {
      const response = await apiFetch(`/admin/ingestion/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: "POST",
        credentials: "include",
        headers: { "X-CSRF-Token": csrfToken, "Idempotency-Key": key },
      });
      if (!response.ok) {
        if (response.status === 409) {
          delete retryKeys.current[jobId];
          await loadJobs();
          setJobMessage("The server no longer allows this retry. Refresh Processing History to check the current status.");
          return;
        } else {
          throw new Error(await safeProblem(response));
        }
      }
      const result = (await response.json()) as { run: { background_job_id: string } };
      setRecoveryRunIds((current) => ({ ...current, [jobId]: result.run.background_job_id }));
      delete retryKeys.current[jobId];
      await loadJobs();
      setJobMessage("Recovery was queued. Processing History has been refreshed.");
    } catch (cause) {
      setJobMessage(cause instanceof Error ? cause.message : "The recovery request could not be completed.");
    } finally {
      setRetryingJobId("");
    }
  }

  async function selectFile(selected: File | null) {
    setFile(selected);
    setPreview(null);
    setRows([]);
    setProcessingMode("");
    setSyntheticDataAcknowledged(false);
    setConfirmationKey("");
    setConfirmedJob(null);
    setMappings([]);
    setHeaders([]);
    setError("");
    setPage(1);
    if (!selected) return;
    try {
      const parsed = await readCsvHeader(selected);
      if (!parsed.length || parsed.some((header) => !header)) throw new Error("The CSV header must name every source column.");
      setHeaders(parsed);
      setMappings(parsed.map(() => ""));
    } catch (cause) {
      setFile(null);
      setError(cause instanceof Error ? cause.message : "The CSV header could not be read.");
    }
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    await selectFile(selected);
  }

  function handleFileDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setFileDragActive(false);
    if (confirming) return;
    const selected = event.dataTransfer.files?.[0] ?? null;
    if (selected) void selectFile(selected);
  }

  function clearFile() {
    if (fileInputRef.current) fileInputRef.current.value = "";
    void selectFile(null);
    fileInputRef.current?.focus();
  }

  async function copyJobId(jobId: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable.");
      await navigator.clipboard.writeText(jobId);
      announce("Job ID copied to clipboard.");
    } catch {
      announce("Could not copy the Job ID. Open Technical details and select the ID to copy it manually.");
    }
  }

  function toggleTechnicalDetails(jobId: string) {
    setTechnicalDetailsOpen((current) => {
      const next = new Set(current);
      if (next.has(jobId)) next.delete(jobId);
      else next.add(jobId);
      return next;
    });
  }

  async function createPreview() {
    if (!file || !csrfToken || !mappingValid) return;
    setLoading(true);
    setError("");
    setPreview(null);
    setProcessingMode("");
    setSyntheticDataAcknowledged(false);
    setConfirmationKey("");
    setConfirmedJob(null);
    try {
      const form = new FormData();
      form.append("upload_kind", kind);
      form.append("column_mappings", JSON.stringify(headers.map((source_header, source_column_index) => ({
        source_column_index,
        source_header,
        target_field: mappings[source_column_index],
      }))));
      form.append("file", file, file.name);
      const response = await apiFetch("/admin/ingestion/previews", {
        method: "POST",
        credentials: "include",
        headers: { "X-CSRF-Token": csrfToken, "Idempotency-Key": crypto.randomUUID() },
        body: form,
      });
      if (!response.ok) throw new Error(await safeProblem(response));
      const result = (await response.json()) as Preview;
      setPreview(result);
      setProcessingMode("");
      setSyntheticDataAcknowledged(false);
      setConfirmationKey(crypto.randomUUID());
      setConfirmedJob(null);
      setPage(1);
      await loadRows(result.preview_id, 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The upload could not be completed. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function loadRows(previewId: string, requestedPage: number) {
    const response = await apiFetch(`/admin/ingestion/previews/${encodeURIComponent(previewId)}/rows?page=${requestedPage}&page_size=50`, {
      credentials: "include",
    });
    if (!response.ok) throw new Error(await safeProblem(response));
    const result = (await response.json()) as { items: PreviewRow[] };
    setRows(result.items);
  }

  async function changePage(nextPage: number) {
    if (!preview) return;
    setError("");
    setLoading(true);
    try {
      await loadRows(preview.preview_id, nextPage);
      setPage(nextPage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The preview rows could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  async function confirmImport() {
    if (!preview || !csrfToken || !confirmationKey || preview.state !== "READY" || preview.counts.accepted_rows < 1) return;
    const processingModeRequired = needsProcessingMode(preview.upload_kind);
    if (processingModeRequired && !processingMode) return;
    if (processingMode === "LOCAL_HYBRID" && !syntheticDataAcknowledged) return;
    setConfirming(true);
    setError("");
    try {
      const confirmationBody: { verified_sha256: string; processing_mode?: ProcessingMode; synthetic_data_acknowledged?: boolean } = {
        verified_sha256: preview.verified_sha256,
      };
      if (processingModeRequired) confirmationBody.processing_mode = processingMode as ProcessingMode;
      if (processingMode === "LOCAL_HYBRID") confirmationBody.synthetic_data_acknowledged = syntheticDataAcknowledged;
      const response = await apiFetch(`/admin/ingestion/previews/${encodeURIComponent(preview.preview_id)}/confirm`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
          "Idempotency-Key": confirmationKey,
        },
        body: JSON.stringify(confirmationBody),
      });
      if (!response.ok) throw new Error(await safeProblem(response));
      const job = (await response.json()) as IngestionJob;
      setConfirmedJob(job);
      setPreview({ ...preview, state: "CONFIRMED" });
      await loadJobs(1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The import could not be confirmed. Try again.");
    } finally {
      setConfirming(false);
    }
  }

  const selectedTemplate = KINDS.find((item) => item.value === kind)!;
  const sampleResources = [
    { kind: "REVIEWS" as const, label: "Download synthetic Reviews-v2 sample", href: "/samples/local-hybrid-samples-v1/reviews-v2.csv" },
    { kind: "RETURNS" as const, label: "Download synthetic Returns-v2 sample", href: "/samples/local-hybrid-samples-v1/returns-v2.csv" },
  ];
  const primarySample = sampleResources.find((sample) => sample.kind === kind);
  const additionalSamples = sampleResources.filter((sample) => sample.kind !== kind);
  const previewDisabled = !file || !mappingValid || loading || confirming;
  const previewReason = loading
    ? "Preview validation is in progress."
    : confirming
      ? "Import confirmation is in progress."
      : !file
        ? "Choose a CSV file before creating a preview."
        : !mappingValid
          ? "Map every required source column before creating a preview."
          : "Your file and required mappings are ready for server validation.";

  return (
    <>
    <Card variant="outlined" sx={{ mt: 3 }}>
      <CardContent>
        <Stack spacing={2}>
          <Box><Typography component="h2" variant="h5">Import data from CSV</Typography><Typography color="text.secondary">Select a file, map source columns, validate the server preview, then confirm the import.</Typography></Box>
          <Stepper activeStep={activeStep} alternativeLabel sx={{ px: { xs: 0, sm: 1 }, overflowX: "auto", "& .MuiStepLabel-label": { fontSize: { xs: 10, sm: 12 } } }}>
            {["Select file", "Map columns", "Validate preview", "Confirm import", "Processing status"].map((label) => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}
          </Stepper>
          <Box aria-label="Resources for selected CSV type">
            <Typography component="h3" variant="subtitle1">Resources for {selectedTemplate.label}</Typography>
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
              <ActionButton component="a" href={`/admin/ingestion/templates/${kind}`} intent="tertiary" disabled={confirming} disabledReason="Finish import confirmation before opening a template download.">
                Download {selectedTemplate.label} template
              </ActionButton>
              {primarySample && (
                <ActionButton component="a" href={primarySample.href} download intent="tertiary" disabled={confirming} disabledReason="Finish import confirmation before opening a sample download.">
                  {primarySample.label}
                </ActionButton>
              )}
            </Stack>
            {primarySample && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              This versioned {kind === "REVIEWS" ? "Reviews" : "Returns"} example contains synthetic feedback only. Acknowledgement does not verify data origin; real customer data is not permitted for Local Hybrid processing.
            </Typography>}
            <Box sx={{ mt: 1 }}>
              <ActionButton
                intent="tertiary"
                aria-expanded={resourcesExpanded}
                aria-controls="ingestion-resource-disclosure"
                onClick={() => setResourcesExpanded((expanded) => !expanded)}
              >
                All templates &amp; sample manifest
              </ActionButton>
              <Stack
                id="ingestion-resource-disclosure"
                direction="row"
                spacing={1}
                useFlexGap
                hidden={!resourcesExpanded}
                sx={{ display: resourcesExpanded ? "flex" : "none", flexWrap: "wrap", mt: 1 }}
              >
                {KINDS.filter((item) => item.value !== kind).map((item) => (
                  <ActionButton key={item.value} component="a" href={`/admin/ingestion/templates/${item.value}`} intent="tertiary" disabled={confirming} disabledReason="Finish import confirmation before opening a template download.">
                    Download {item.label} template
                  </ActionButton>
                ))}
                {additionalSamples.map((sample) => (
                  <ActionButton key={sample.kind} component="a" href={sample.href} download intent="tertiary" disabled={confirming} disabledReason="Finish import confirmation before opening a sample download.">
                    {sample.label}
                  </ActionButton>
                ))}
                <ActionButton component="a" href="/samples/local-hybrid-samples-v1/manifest.json" download intent="tertiary" disabled={confirming} disabledReason="Finish import confirmation before opening the sample manifest.">
                  Download sample manifest
                </ActionButton>
              </Stack>
            </Box>
          </Box>
          <DisabledControlReason disabled={confirming} label="CSV type" reason="Wait for import confirmation to finish before changing the CSV type." fullWidth>
          <FormControl fullWidth sx={{ maxWidth: 460 }} disabled={confirming}>
            <InputLabel id="upload-kind-label">CSV type</InputLabel>
            <Select
              labelId="upload-kind-label"
              label="CSV type"
              value={kind}
              disabled={confirming}
              onChange={(event) => {
                setKind(event.target.value as UploadKind);
                setMappings(headers.map(() => ""));
                setPreview(null);
                setProcessingMode("");
                setSyntheticDataAcknowledged(false);
                setConfirmationKey("");
                setConfirmedJob(null);
              }}
            >
              {KINDS.map((item) => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
            </Select>
          </FormControl>
          </DisabledControlReason>
          <Box
            role="group"
            aria-labelledby="csv-dropzone-title"
            aria-disabled={confirming || undefined}
            onClick={(event) => {
              const target = event.target;
              if (target instanceof HTMLElement && target.closest("button, input")) return;
              if (!confirming) fileInputRef.current?.click();
            }}
            onDragEnter={(event) => { event.preventDefault(); if (!confirming) setFileDragActive(true); }}
            onDragOver={(event) => { event.preventDefault(); if (!confirming) setFileDragActive(true); }}
            onDragLeave={() => setFileDragActive(false)}
            onDrop={handleFileDrop}
            sx={{
              border: "1px dashed",
              borderColor: fileDragActive ? "primary.main" : "text.secondary",
              borderRadius: 2,
              p: 2,
              bgcolor: fileDragActive ? "action.hover" : "background.paper",
              cursor: confirming ? "not-allowed" : "pointer",
              "&:focus-within": { outline: "3px solid", outlineColor: "primary.main", outlineOffset: 2 },
            }}
          >
            <Typography id="csv-dropzone-title" component="h3" variant="subtitle1">Select a CSV file</Typography>
            <Typography id="csv-dropzone-instructions" variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              Drop a CSV file here, or use the keyboard-accessible file chooser. Only the header is read on this step.
            </Typography>
            {file && <Typography variant="body2" sx={{ overflowWrap: "anywhere", mb: 1 }}>
              Selected file: {file.name} · {formatBytes(file.size)}
            </Typography>}
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
              <ActionButton intent="secondary" onClick={() => fileInputRef.current?.click()} disabled={confirming} disabledReason="Wait for import confirmation to finish before choosing another CSV file.">
                {file ? "Replace file" : "Choose CSV file"}
              </ActionButton>
              {file && <ActionButton intent="tertiary" onClick={clearFile} disabled={confirming} disabledReason="Wait for import confirmation to finish before clearing the selected file.">Clear file</ActionButton>}
            </Stack>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              aria-label="CSV file"
              aria-describedby="csv-dropzone-instructions"
              disabled={confirming}
              onChange={chooseFile}
              style={visuallyHiddenStyle}
            />
          </Box>
          {headers.length > 0 && (
            <Box>
              <Typography component="h3" variant="h6" sx={{ mb: 1 }}>Map source columns</Typography>
              <Stack spacing={1.5}>
                {headers.map((header, index) => {
                  const label = `Source column ${index + 1}: ${header}`;
                  const usedByOther = new Set(mappings.filter((_value, mappingIndex) => mappingIndex !== index && _value && _value !== "IGNORE"));
                  return (
                    <Stack key={`${index}-${header}`} direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
                      <Typography sx={{ minWidth: 220, overflowWrap: "anywhere" }}>{label}</Typography>
                      <DisabledControlReason disabled={confirming} label={`Canonical field for source column ${index + 1}`} reason="Wait for import confirmation to finish before changing source mappings." fullWidth>
                      <FormControl fullWidth size="small" disabled={confirming}>
                        <InputLabel id={`mapping-label-${index}`}>Canonical field for source column {index + 1}</InputLabel>
                        <Select
                          labelId={`mapping-label-${index}`}
                          label={`Canonical field for source column ${index + 1}`}
                          value={mappings[index] ?? ""}
                          disabled={confirming}
                          onChange={(event) => {
                            const next = [...mappings];
                            next[index] = event.target.value;
                            setMappings(next);
                            setPreview(null);
                            setProcessingMode("");
                            setSyntheticDataAcknowledged(false);
                            setConfirmationKey("");
                            setConfirmedJob(null);
                          }}
                        >
                          <MenuItem value=""><em>Choose a field</em></MenuItem>
                          {choices.map((target) => (
                          <MenuItem key={target} value={target} disabled={target !== "IGNORE" && usedByOther.has(target)}>
                              {target === "IGNORE" ? "IGNORE" : `${target}${required.includes(target) ? " (required)" : " (optional)"}${target !== "IGNORE" && usedByOther.has(target) ? " (already assigned)" : ""}`}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                      </DisabledControlReason>
                    </Stack>
                  );
                })}
              </Stack>
            </Box>
          )}
          {error && <Alert role="alert" severity="error">{error}</Alert>}
          <ActionButton intent="primary" onClick={createPreview} disabled={previewDisabled} disabledReason={previewReason} aria-describedby="preview-readiness-help" sx={{ alignSelf: "flex-start" }}>
            {loading ? "Validating preview…" : "Validate and create preview"}
          </ActionButton>
          <Typography id="preview-readiness-help" variant="body2" color="text.secondary" aria-live="polite">
            {previewReason}
          </Typography>
          {preview && (
            <Box>
              <Stack spacing={1.25}>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}>
                  <Box><Typography component="h3" variant="h6">Preview {preview.preview_id}</Typography><Typography variant="body2" color="text.secondary">Validated CSV · {preview.original_filename}</Typography></Box>
                  <Chip label={stateLabel(preview.state)} color={preview.state === "READY" ? "success" : preview.state === "REJECTED" ? "error" : "default"} variant="outlined" />
                </Stack>
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                  <Chip label={`${preview.counts.accepted_rows} accepted`} color="success" variant="outlined" />
                  <Chip label={`${preview.counts.rejected_rows} rejected`} color={preview.counts.rejected_rows ? "warning" : "default"} variant="outlined" />
                  <Chip label={`${preview.counts.duplicate_noop_rows} duplicate no-op`} variant="outlined" />
                  <Chip label={`${preview.counts.conflict_rows} conflicts`} color={preview.counts.conflict_rows ? "warning" : "default"} variant="outlined" />
                  <Chip label={`${preview.counts.total_rows} total rows`} variant="outlined" />
                </Stack>
                <Typography variant="caption" color="text.secondary">File size: {preview.file_size_bytes} bytes · Parser: {preview.parser_contract_version} · Verified SHA-256: {preview.verified_sha256}</Typography>
              </Stack>
              {preview.rejection_report?.available && preview.rejection_report.href && (
                <ActionButton component="a" href={preview.rejection_report.href} download intent="secondary">
                  Download rejection report
                </ActionButton>
              )}
              {isNarrow ? (
                <Stack role="list" aria-label="Preview row outcomes" spacing={1} sx={{ minWidth: 0, mt: 1.5 }}>
                  {rows.map((row) => (
                    <Card key={row.row_number} role="listitem" variant="outlined">
                      <CardContent>
                        <Stack spacing={1} sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                          <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
                            <Typography component="h3" variant="subtitle1">Row {row.row_number}</Typography>
                            <Chip size="small" label={stateLabel(row.row_status)} color={row.row_status === "ACCEPTED" ? "success" : row.row_status === "REJECTED" || row.row_status === "CONFLICT" ? "warning" : "default"} variant="outlined" />
                          </Stack>
                          <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}><strong>Source identity:</strong> {row.source_record_id ?? "—"}</Typography>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="body2"><strong>Reference outcomes:</strong></Typography>
                            {row.reference_outcomes?.length ? (
                              <Stack spacing={0.25} sx={{ mt: 0.25 }}>
                                {row.reference_outcomes.map((outcome) => (
                                  <Typography key={`${outcome.reference_type}-${outcome.source_identifier ?? "missing"}`} variant="body2" sx={{ overflowWrap: "anywhere" }}>
                                    {outcome.reference_type}: {stateLabel(outcome.outcome)}{outcome.source_identifier ? ` · ${outcome.source_identifier}` : ""}
                                  </Typography>
                                ))}
                              </Stack>
                            ) : <Typography variant="body2">—</Typography>}
                          </Box>
                          <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}><strong>Reason:</strong> {(row.rejection_detail ?? row.rejection_codes.join(", ")) || "—"}</Typography>
                        </Stack>
                      </CardContent>
                    </Card>
                  ))}
                  {rows.length === 0 && <Typography role="status">No preview rows are available on this page.</Typography>}
                </Stack>
              ) : (
              <TableContainer sx={{ mt: 1.5 }}><Table size="small" aria-label="Preview row outcomes">
                <TableHead><TableRow><TableCell>Row</TableCell><TableCell>Status</TableCell><TableCell>Source identity</TableCell><TableCell>Reference outcomes</TableCell><TableCell>Reason</TableCell></TableRow></TableHead>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.row_number}>
                      <TableCell>{row.row_number}</TableCell>
                      <TableCell><Chip size="small" label={stateLabel(row.row_status)} color={row.row_status === "ACCEPTED" ? "success" : row.row_status === "REJECTED" || row.row_status === "CONFLICT" ? "warning" : "default"} variant="outlined" /></TableCell>
                      <TableCell>{row.source_record_id ?? "—"}</TableCell>
                      <TableCell>
                        {row.reference_outcomes?.length ? (
                          <Stack spacing={0.25}>
                            {row.reference_outcomes.map((outcome) => (
                              <Typography key={`${outcome.reference_type}-${outcome.source_identifier ?? "missing"}`} variant="caption">
                                {outcome.reference_type}: {stateLabel(outcome.outcome)}{outcome.source_identifier ? ` · ${outcome.source_identifier}` : ""}
                              </Typography>
                            ))}
                          </Stack>
                        ) : "—"}
                      </TableCell>
                      <TableCell>{(row.rejection_detail ?? row.rejection_codes.join(", ")) || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table></TableContainer>
              )}
              <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                <ActionButton intent="secondary" onClick={() => void changePage(page - 1)} disabled={page <= 1 || loading || confirming} disabledReason={loading || confirming ? "Wait for the current import step to finish." : "You are already on the first preview page."}>Previous</ActionButton>
                <Typography sx={{ alignSelf: "center" }}>Page {page}</Typography>
                <ActionButton intent="secondary" onClick={() => void changePage(page + 1)} disabled={rows.length < 50 || loading || confirming} disabledReason={loading || confirming ? "Wait for the current import step to finish." : "There are no more preview rows."}>Next</ActionButton>
              </Stack>
              {preview.state === "READY" && preview.counts.accepted_rows > 0 && (
                <Stack spacing={1.5} sx={{ mt: 2, maxWidth: 460 }}>
                  {needsProcessingMode(preview.upload_kind) ? (
                    <>
                      {preview.upload_kind === "REVIEWS" && preview.local_demo_eligible === true && (
                        <Alert severity="info">
                          The server verified the approved synthetic reviews fixture. Local Classification uses deterministic local rules; live OpenAI analysis is not active in this workspace.
                        </Alert>
                      )}
                      <DisabledControlReason disabled={Boolean(confirmedJob) || confirming} label="Processing mode" reason={confirmedJob ? "This import has already been confirmed." : "Import confirmation is in progress."} fullWidth>
                      <FormControl fullWidth disabled={Boolean(confirmedJob) || confirming}>
                        <InputLabel id="processing-mode-label">Processing mode</InputLabel>
                        <Select
                          labelId="processing-mode-label"
                          label="Processing mode"
                          value={processingMode}
                          onChange={(event) => {
                            setProcessingMode(event.target.value as ProcessingMode | "");
                            setSyntheticDataAcknowledged(false);
                          }}
                          disabled={Boolean(confirmedJob) || confirming}
                        >
                          <MenuItem value=""><em>Choose a processing mode</em></MenuItem>
                          <MenuItem value="HISTORICAL_BATCH">Historical batch</MenuItem>
                          <MenuItem value="INCREMENTAL_RESPONSES">Incremental responses</MenuItem>
                          {preview.upload_kind === "REVIEWS" && preview.local_demo_eligible === true && (
                          <MenuItem value="LOCAL_DEMO">Local Classification · rule-based</MenuItem>
                          )}
                          <MenuItem value="LOCAL_HYBRID">Local Hybrid Classification · synthetic only</MenuItem>
                        </Select>
                      </FormControl>
                      </DisabledControlReason>
                      {processingMode === "LOCAL_HYBRID" && <>
                        <Alert severity="warning">
                          Local Hybrid uses the pinned model on this server. Use synthetic data only. This acknowledgement is recorded but does not prove the data is synthetic; real customer data is not permitted. Processing stays local and does not call OpenAI.
                        </Alert>
                        <DisabledControlReason disabled={Boolean(confirmedJob) || confirming} label="Synthetic-data acknowledgement" reason={confirmedJob ? "This import has already been confirmed." : "Import confirmation is in progress."} fullWidth>
                          <FormControlLabel
                            control={<Checkbox checked={syntheticDataAcknowledged} onChange={(event) => setSyntheticDataAcknowledged(event.target.checked)} disabled={Boolean(confirmedJob) || confirming} />}
                            label="I acknowledge this file contains synthetic data."
                          />
                        </DisabledControlReason>
                      </>}
                    </>
                  ) : (
                    <Typography color="text.secondary">Reference imports do not use a classification processing mode.</Typography>
                  )}
          <ActionButton intent="primary" onClick={() => void confirmImport()} disabled={(needsProcessingMode(preview.upload_kind) && !processingMode) || (processingMode === "LOCAL_HYBRID" && !syntheticDataAcknowledged) || Boolean(confirmedJob) || confirming} disabledReason={confirming ? "Import confirmation is in progress." : confirmedJob ? "This preview has already been confirmed." : needsProcessingMode(preview.upload_kind) && !processingMode ? "Choose a processing mode before confirming this import." : "Acknowledge the synthetic-only requirement before confirming Local Hybrid processing."}>
                    {confirming ? "Confirming import…" : "Confirm import"}
                  </ActionButton>
                </Stack>
              )}
              {confirmedJob && (
                <Alert severity="success" sx={{ mt: 2 }}>
                  {needsProcessingMode(preview.upload_kind)
                    ? "Import confirmed. Job status is available in Processing History."
                    : "Reference import confirmed. Job status is available in Processing History."}
                </Alert>
              )}
            </Box>
          )}
        </Stack>
      </CardContent>
    </Card>
    <Card variant="outlined" sx={{ mt: 3 }}>
      <CardContent>
        <Stack spacing={2}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}>
            <Box><Typography component="h2" variant="h5">Processing History</Typography><Typography color="text.secondary">Review import status and retry eligibility. Recovery is available only when the server confirms safe replay.</Typography></Box>
            <ActionButton intent="tertiary" startIcon={<RefreshIcon />} onClick={() => void loadJobs()} disabled={jobsLoading} disabledReason="Processing history is refreshing.">
              {jobsLoading ? "Refreshing jobs…" : "Refresh jobs"}
            </ActionButton>
          </Stack>
          {jobsError && <Alert role="alert" severity="error">{jobsError}</Alert>}
          {jobMessage && <Alert role="status" severity={jobMessage.startsWith("Recovery was queued.") ? "success" : "info"}>{jobMessage}</Alert>}
          {isNarrow ? (
            <Stack role="list" aria-label="Processing History" spacing={1} sx={{ minWidth: 0 }}>
              {jobs.map((job) => (
                <Card key={job.job_id} role="listitem" variant="outlined">
                  <CardContent>
                    <Stack spacing={1.25} sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                      <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap" }}>
                        <Typography component="h3" variant="subtitle1">{uploadKindLabel(job.upload_kind)}</Typography>
                        <StatusBadge tone={job.status === "COMPLETED" ? "success" : job.status === "FAILED" ? "error" : job.status === "PARTIAL" ? "warning" : "neutral"}>{ingestionStatusLabel(job.status)}</StatusBadge>
                      </Stack>
                      <Typography variant="body2"><strong>Processing mode:</strong> {processingModeLabel(job.processing_mode)}</Typography>
                      <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                        <strong>Progress:</strong> {job.upload_kind?.endsWith("_REFERENCE")
                          ? `${job.counts.accepted_rows} of ${job.counts.total_rows} reference rows accepted`
                          : `${job.counts.persisted_feedback} of ${job.counts.total_rows} feedback rows persisted`}
                      </Typography>
                      <Stack spacing={0.25}>
                        <Typography variant="body2">Created: {formatHistoryTime(job.created_at) ?? "Time unavailable"}</Typography>
                        {job.started_at && <Typography variant="body2">Started: {formatHistoryTime(job.started_at) ?? "Time unavailable"}</Typography>}
                        {job.completed_at && <Typography variant="body2">Completed: {formatHistoryTime(job.completed_at) ?? "Time unavailable"}</Typography>}
                      </Stack>
                      <Box>
                        <Typography variant="subtitle2">{retryReasonCopy(job.retry_eligibility.reason_code).label}</Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{retryReasonCopy(job.retry_eligibility.reason_code).nextStep}</Typography>
                      </Box>
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { xs: "stretch", sm: "flex-start" } }}>
                        <ActionButton component="a" href={`/admin/ingestion/previews/${encodeURIComponent(job.preview_id)}`} intent="tertiary">
                          View preview
                        </ActionButton>
                        {job.rejection_report?.available && job.rejection_report.href && (
                          <ActionButton component="a" href={job.rejection_report.href} download intent="secondary">Rejection report</ActionButton>
                        )}
                        {job.retry_eligibility.eligible ? (
                          <ActionButton
                            intent="secondary"
                            onClick={() => void retryJob(job.job_id)}
                            disabled={retryingJobId === job.job_id}
                            disabledReason="A recovery request for this job is already in progress."
                          >
                            {retryingJobId === job.job_id ? "Retrying…" : "Retry"}
                          </ActionButton>
                        ) : <Typography variant="body2" sx={{ alignSelf: "center" }}>No retry</Typography>}
                      </Stack>
                      <Box>
                        <ActionButton
                          size="small"
                          intent="tertiary"
                          aria-expanded={technicalDetailsOpen.has(job.job_id)}
                          aria-controls={`ingestion-mobile-technical-details-${encodeURIComponent(job.job_id)}`}
                          onClick={() => toggleTechnicalDetails(job.job_id)}
                        >
                          Technical details
                        </ActionButton>
                        <Stack
                          id={`ingestion-mobile-technical-details-${encodeURIComponent(job.job_id)}`}
                          spacing={0.25}
                          hidden={!technicalDetailsOpen.has(job.job_id)}
                          sx={{ display: technicalDetailsOpen.has(job.job_id) ? "flex" : "none", mt: 0.5, overflowWrap: "anywhere" }}
                        >
                          <Typography variant="caption">Job ID: <JobIdentifierLink href={`/admin/ingestion/previews/${encodeURIComponent(job.preview_id)}`}>{job.job_id}</JobIdentifierLink></Typography>
                          {recoveryRunIds[job.job_id] && <Typography variant="caption">Latest recovery run ID: <code>{recoveryRunIds[job.job_id]}</code></Typography>}
                          <ActionButton size="small" intent="tertiary" aria-label={`Copy Job ID ${job.job_id}`} onClick={() => void copyJobId(job.job_id)}>
                            Copy Job ID
                          </ActionButton>
                          <Typography variant="caption">Upload kind: <code>{job.upload_kind ?? "null"}</code></Typography>
                          <Typography variant="caption">Processing mode: <code>{job.processing_mode ?? "null"}</code></Typography>
                          <Typography variant="caption">Status: <code>{job.status}</code></Typography>
                          <Typography variant="caption">Retry eligible: <code>{String(job.retry_eligibility.eligible)}</code></Typography>
                          <Typography variant="caption">Retry reason: <code>{job.retry_eligibility.reason_code}</code></Typography>
                          {job.last_error_code && <Typography variant="caption">Error code: <code>{job.last_error_code}</code></Typography>}
                          <Typography variant="caption">Created at: <code>{job.created_at}</code></Typography>
                          {job.started_at && <Typography variant="caption">Started at: <code>{job.started_at}</code></Typography>}
                          {job.completed_at && <Typography variant="caption">Completed at: <code>{job.completed_at}</code></Typography>}
                        </Stack>
                      </Box>
                    </Stack>
                  </CardContent>
                </Card>
              ))}
              {jobs.length === 0 && !jobsLoading && <Typography role="status">No imports yet. Confirm an import to see its status and next steps here.</Typography>}
            </Stack>
          ) : (
          <TableContainer><Table size="small" aria-label="Processing History">
            <TableHead>
              <TableRow>
                <TableCell>Job</TableCell><TableCell>Import type</TableCell><TableCell>Processing mode</TableCell>
                <TableCell>Status</TableCell><TableCell>Progress</TableCell><TableCell>Timeline (UTC)</TableCell>
                <TableCell>Retry and next step</TableCell><TableCell>Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {jobs.map((job) => (
                <TableRow key={job.job_id}>
                  <TableCell>
                    <ActionButton component="a" href={`/admin/ingestion/previews/${encodeURIComponent(job.preview_id)}`} intent="tertiary">
                      View preview
                    </ActionButton>
                    {job.rejection_report?.available && job.rejection_report.href && (
                      <ActionButton component="a" size="small" href={job.rejection_report.href} download intent="secondary">Rejection report</ActionButton>
                    )}
                    <Box sx={{ mt: 0.5 }}>
                      <ActionButton
                        size="small"
                        intent="tertiary"
                        aria-expanded={technicalDetailsOpen.has(job.job_id)}
                        aria-controls={`ingestion-technical-details-${encodeURIComponent(job.job_id)}`}
                        onClick={() => toggleTechnicalDetails(job.job_id)}
                      >
                        Technical details
                      </ActionButton>
                      <Stack
                        id={`ingestion-technical-details-${encodeURIComponent(job.job_id)}`}
                        spacing={0.25}
                        hidden={!technicalDetailsOpen.has(job.job_id)}
                        sx={{ display: technicalDetailsOpen.has(job.job_id) ? "flex" : "none", mt: 0.5, overflowWrap: "anywhere" }}
                      >
                        <Typography variant="caption">Job ID: <JobIdentifierLink href={`/admin/ingestion/previews/${encodeURIComponent(job.preview_id)}`}>{job.job_id}</JobIdentifierLink></Typography>
                        {recoveryRunIds[job.job_id] && <Typography variant="caption">Latest recovery run ID: <code>{recoveryRunIds[job.job_id]}</code></Typography>}
                        <ActionButton size="small" intent="tertiary" aria-label={`Copy Job ID ${job.job_id}`} onClick={() => void copyJobId(job.job_id)}>
                          Copy Job ID
                        </ActionButton>
                        <Typography variant="caption">Upload kind: <code>{job.upload_kind ?? "null"}</code></Typography>
                        <Typography variant="caption">Processing mode: <code>{job.processing_mode ?? "null"}</code></Typography>
                        <Typography variant="caption">Status: <code>{job.status}</code></Typography>
                        <Typography variant="caption">Retry eligible: <code>{String(job.retry_eligibility.eligible)}</code></Typography>
                        <Typography variant="caption">Retry reason: <code>{job.retry_eligibility.reason_code}</code></Typography>
                        {job.last_error_code && <Typography variant="caption">Error code: <code>{job.last_error_code}</code></Typography>}
                        <Typography variant="caption">Created at: <code>{job.created_at}</code></Typography>
                        {job.started_at && <Typography variant="caption">Started at: <code>{job.started_at}</code></Typography>}
                        {job.completed_at && <Typography variant="caption">Completed at: <code>{job.completed_at}</code></Typography>}
                      </Stack>
                    </Box>
                  </TableCell>
                  <TableCell>{uploadKindLabel(job.upload_kind)}</TableCell>
                  <TableCell>{processingModeLabel(job.processing_mode)}</TableCell>
                  <TableCell><StatusBadge tone={job.status === "COMPLETED" ? "success" : job.status === "FAILED" ? "error" : job.status === "PARTIAL" ? "warning" : "neutral"}>{ingestionStatusLabel(job.status)}</StatusBadge></TableCell>
                  <TableCell>
                    {job.upload_kind?.endsWith("_REFERENCE")
                      ? `${job.counts.accepted_rows} of ${job.counts.total_rows} reference rows accepted`
                      : `${job.counts.persisted_feedback} of ${job.counts.total_rows} feedback rows persisted`}
                  </TableCell>
                  <TableCell>
                    <Stack spacing={0.25}>
                      <Typography variant="body2">Created: {formatHistoryTime(job.created_at) ?? "Time unavailable"}</Typography>
                      {job.started_at && <Typography variant="body2">Started: {formatHistoryTime(job.started_at) ?? "Time unavailable"}</Typography>}
                      {job.completed_at && <Typography variant="body2">Completed: {formatHistoryTime(job.completed_at) ?? "Time unavailable"}</Typography>}
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Typography variant="subtitle2">{retryReasonCopy(job.retry_eligibility.reason_code).label}</Typography>
                    <Typography variant="body2" color="text.secondary">{retryReasonCopy(job.retry_eligibility.reason_code).nextStep}</Typography>
                  </TableCell>
                  <TableCell>
                    {job.retry_eligibility.eligible && (
                      <ActionButton
                        size="small"
                        intent="secondary"
                        onClick={() => void retryJob(job.job_id)}
                        disabled={retryingJobId === job.job_id}
                        disabledReason="A recovery request for this job is already in progress."
                      >
                        {retryingJobId === job.job_id ? "Retrying…" : "Retry"}
                      </ActionButton>
                    )}
                    {!job.retry_eligibility.eligible && <Typography variant="body2">No retry</Typography>}
                  </TableCell>
                </TableRow>
              ))}
              {jobs.length === 0 && !jobsLoading && (
                <TableRow><TableCell colSpan={8}>No imports yet. Confirm an import to see its status and next steps here.</TableCell></TableRow>
              )}
            </TableBody>
          </Table></TableContainer>
          )}
          <Stack direction="row" spacing={1}>
            <ActionButton intent="secondary" onClick={() => void loadJobs(jobsPage - 1)} disabled={jobsPage <= 1 || jobsLoading} disabledReason={jobsLoading ? "Processing history is loading." : "You are already on the first jobs page."}>Previous jobs</ActionButton>
            <Typography sx={{ alignSelf: "center" }}>Page {jobsPage} of {jobsTotalPages}</Typography>
            <ActionButton intent="secondary" onClick={() => void loadJobs(jobsPage + 1)} disabled={jobsPage >= jobsTotalPages || jobsLoading} disabledReason={jobsLoading ? "Processing history is loading." : "You are already on the last jobs page."}>Next jobs</ActionButton>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
    </>
  );
}
