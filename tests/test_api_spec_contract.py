from pathlib import Path

import yaml

from productpulse.main import create_app


def test_openapi_demo_mode_contract_is_parseable_and_exposes_server_bound_fields():
    spec_path = Path(__file__).resolve().parents[1] / "docs" / "API_SPEC.yaml"
    spec = yaml.safe_load(spec_path.read_text(encoding="utf-8"))

    assert spec["openapi"] == "3.1.0"
    assert spec["info"]["version"] == "1.6.1"
    schemas = spec["components"]["schemas"]
    assert "LOCAL_DEMO" in schemas["ImportProcessingMode"]["enum"]
    assert "LOCAL_HYBRID" in schemas["ImportProcessingMode"]["enum"]
    assert "LOCAL_DEMO" in schemas["ClassifierProvider"]["enum"]
    assert "LOCAL_HYBRID" in schemas["ClassifierProvider"]["enum"]
    assert schemas["UploadPreview"]["properties"]["local_demo_eligible"]["type"] == "boolean"
    assert "reference_outcomes" not in schemas["UploadPreview"]["properties"]
    assert "reference_outcomes" in schemas["PreviewRow"]["properties"]
    assert schemas["PreviewReferenceOutcome"]["properties"]["source_identifier"]["type"] == ["string", "null"]
    confirmation = spec["paths"]["/admin/ingestion/previews/{preview_id}/confirm"]["post"]
    confirmation_schema = confirmation["requestBody"]["content"]["application/json"]["schema"]["$ref"]
    assert confirmation_schema == "#/components/schemas/ConfirmPreviewRequest"
    assert schemas["ConfirmPreviewRequest"]["properties"]["processing_mode"]["$ref"] == "#/components/schemas/ImportProcessingMode"
    assert schemas["ConfirmPreviewRequest"]["properties"]["synthetic_data_acknowledged"]["type"] == "boolean"
    classification = schemas["ClassificationSummary"]
    assert {"classifier_provider", "taxonomy_version_id"}.issubset(classification["required"])
    assert "local_ruleset_version" in classification["properties"]
    assert {"model_revision", "local_reference_library_version", "local_threshold_version"}.issubset(classification["properties"])
    assert "/readiness" in spec["paths"]
    assert "/dashboard/provisional-demo-trends" in spec["paths"]

    def parameter_names(path: str) -> set[str]:
        result = set()
        for parameter in spec["paths"][path]["get"]["parameters"]:
            if "$ref" in parameter:
                parameter = spec["components"]["parameters"][parameter["$ref"].rsplit("/", 1)[-1]]
            result.add(parameter["name"])
            if parameter["name"] == "classifier_provider":
                assert parameter["required"] is True
        return result

    for path in ("/dashboard/summary", "/dashboard/trends", "/products", "/products/{product_id}", "/feedback", "/feedback/{feedback_id}"):
        assert "classifier_provider" in parameter_names(path)
    assert "taxonomy_version_id" in parameter_names("/dashboard/summary")
    for path in ("/feedback", "/feedback/{feedback_id}"):
        assert "taxonomy_version_id" in parameter_names(path)
    provisional = parameter_names("/dashboard/provisional-demo-trends")
    assert {"classifier_provider", "taxonomy_version_id", "as_of_utc"}.issubset(provisional)
    assert schemas["ProductSummary"]["properties"]["classifier_provider"]["$ref"] == "#/components/schemas/ClassifierProvider"
    assert schemas["ProvisionalDemoTrend"]["properties"]["ratio"]["type"] == ["number", "null"]

    openapi = create_app().openapi()
    assert "/readiness" in openapi["paths"]
    for path in ("/dashboard/summary", "/dashboard/trends", "/products", "/products/{product_id}", "/feedback", "/feedback/{feedback_id}"):
        provider_parameter = next(
            item for item in openapi["paths"][path]["get"]["parameters"]
            if item["name"] == "classifier_provider"
        )
        assert provider_parameter["schema"]["enum"] == ["OPENAI", "LOCAL_DEMO", "LOCAL_HYBRID"]
    assert "synthetic_data_acknowledged" in openapi["components"]["schemas"]["ConfirmPreviewRequest"]["properties"]
    classification_schema = openapi["components"]["schemas"]["ClassificationSummary"]
    assert {"model_revision", "local_reference_library_version", "local_threshold_version"}.issubset(
        classification_schema["required"]
    )
