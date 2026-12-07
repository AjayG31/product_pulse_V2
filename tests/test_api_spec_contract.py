from pathlib import Path

import yaml


def test_openapi_demo_mode_contract_is_parseable_and_exposes_server_bound_fields():
    spec_path = Path(__file__).resolve().parents[1] / "docs" / "API_SPEC.yaml"
    spec = yaml.safe_load(spec_path.read_text(encoding="utf-8"))

    assert spec["openapi"] == "3.1.0"
    assert spec["info"]["version"] == "1.5.7"
    schemas = spec["components"]["schemas"]
    assert "LOCAL_DEMO" in schemas["ImportProcessingMode"]["enum"]
    assert "LOCAL_DEMO" in schemas["ClassifierProvider"]["enum"]
    assert schemas["UploadPreview"]["properties"]["local_demo_eligible"]["type"] == "boolean"
    confirmation = spec["paths"]["/admin/ingestion/previews/{preview_id}/confirm"]["post"]
    confirmation_schema = confirmation["requestBody"]["content"]["application/json"]["schema"]["$ref"]
    assert confirmation_schema == "#/components/schemas/ConfirmPreviewRequest"
    assert schemas["ConfirmPreviewRequest"]["properties"]["processing_mode"]["$ref"] == "#/components/schemas/ImportProcessingMode"
    classification = schemas["ClassificationSummary"]
    assert {"classifier_provider", "taxonomy_version_id"}.issubset(classification["required"])
    assert "local_ruleset_version" in classification["properties"]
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
    provisional = parameter_names("/dashboard/provisional-demo-trends")
    assert {"classifier_provider", "taxonomy_version_id", "as_of_utc"}.issubset(provisional)
    assert schemas["ProductSummary"]["properties"]["classifier_provider"]["$ref"] == "#/components/schemas/ClassifierProvider"
    assert schemas["ProvisionalDemoTrend"]["properties"]["ratio"]["type"] == ["number", "null"]
