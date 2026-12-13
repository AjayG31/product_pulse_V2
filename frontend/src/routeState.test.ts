import { describe, expect, it } from "vitest";

import { parseWorkspaceRoute, serializeWorkspaceRoute } from "./routeState";

describe("safe workspace URL state", () => {
  it("round trips Overview context and only API-supported safe filters", () => {
    const state = parseWorkspaceRoute("?classifier_provider=LOCAL_DEMO&taxonomy_version_id=tax_local_demo_apparel_v1&from_utc=2026-12-01T00%3A00%3A00Z&to_utc=2026-12-12T00%3A00%3A00Z&bucket=week&product_id=P1001&category_code=material_durability&supplier_id=SUP01&batch_id=B101&logical_defect_id=SEAM_FAILURE&severity=HIGH&incident_status=INVESTIGATING&source_type=REVIEW");

    expect(state.view).toBe("overview");
    expect(state.overviewFilters).toEqual({
      from_utc: "2026-12-01T00:00:00.000Z",
      to_utc: "2026-12-12T00:00:00.000Z",
      bucket: "week",
      product_id: "P1001",
      category_code: "material_durability",
      supplier_id: "SUP01",
      batch_id: "B101",
      logical_defect_id: "SEAM_FAILURE",
      severity: "HIGH",
      incident_status: "INVESTIGATING",
      source_type: "REVIEW",
    });

    const serialized = new URLSearchParams(serializeWorkspaceRoute(state));
    expect(serialized.get("classifier_provider")).toBe("LOCAL_DEMO");
    expect(serialized.get("taxonomy_version_id")).toBe("tax_local_demo_apparel_v1");
    expect(serialized.get("category_code")).toBe("material_durability");
    expect(serialized.get("source_type")).toBe("REVIEW");
  });

  it("keeps Product pagination and dates while rejecting unsupported filters and free text", () => {
    const state = parseWorkspaceRoute("?view=products&classifier_provider=LOCAL_HYBRID&taxonomy_version_id=tax_hybrid_outerwear_v2&productId=P%3A2002&page=3&page_size=25&sort_by=name&sort_order=asc&from_utc=2026-12-01T00%3A00%3A00Z&to_utc=2026-12-12T00%3A00%3A00Z&category_code=outerwear&supplier_id=SUP01&q=customer+feedback&feedbackId=feedback-1&feedback_text=private+text&unexpected=value");

    expect(state.view).toBe("products");
    expect(state.productId).toBe("P:2002");
    expect(state.productList).toEqual({
      page: 3,
      page_size: 25,
      sort_by: "name",
      sort_order: "asc",
      from_utc: "2026-12-01T00:00:00.000Z",
      to_utc: "2026-12-12T00:00:00.000Z",
    });
    expect(state.overviewFilters).toEqual({});

    const serialized = serializeWorkspaceRoute(state);
    expect(serialized).toContain("productId=P%3A2002");
    expect(serialized).toContain("page=3");
    expect(serialized).toContain("page_size=25");
    expect(serialized).not.toMatch(/q=|feedbackId|feedback_text|customer|private|category_code|supplier_id|unexpected/);
  });

  it("keeps valid Feedback state while stripping invalid filters and free text", () => {
    const state = parseWorkspaceRoute("?view=feedback&classifier_provider=BAD&taxonomy_version_id=%00&productId=x&severity=URGENT&incident_status=UNKNOWN&source_type=EMAIL&page=0&page_size=101&sort_by=feedback_text&from_utc=not-a-date&to_utc=2026-12-01T00%3A00%3A00Z&feedbackId=secret&q=raw+feedback");

    expect(state.view).toBe("feedback");
    expect(state.classifier_provider).toBe("");
    expect(state.taxonomy_version_id).toBe("");
    expect(state.productId).toBeUndefined();
    expect(state.productList).toEqual({ page: 1, page_size: 50, sort_by: "defect_feedback_count", sort_order: "desc", to_utc: "2026-12-01T00:00:00.000Z" });
    expect(state.feedback).toEqual({ page: 1, page_size: 50, sort_by: "event_time_utc", sort_order: "desc", feedbackId: "secret", to_utc: "2026-12-01T00:00:00.000Z" });
    const serialized = serializeWorkspaceRoute(state);
    expect(serialized).toContain("to_utc=2026-12-01T00%3A00%3A00.000Z");
    expect(serialized).toContain("feedbackId=secret");
    expect(serialized).not.toMatch(/feedback_text|raw|q=/);
  });

  it("restores only safe Feedback filters and selection, never free text", () => {
    const state = parseWorkspaceRoute("?view=feedback&classifier_provider=LOCAL_HYBRID&taxonomy_version_id=tax_hybrid_outerwear_v2&page=4&page_size=25&sort_by=source_record_id&sort_order=asc&feedbackId=fdb-123&source_type=RETURN&product_id=P%3A1&supplier_id=SUP-1&batch_id=B-2&from_utc=2026-12-01T00%3A00%3A00Z&to_utc=2026-12-12T00%3A00%3A00Z&category_code=material_durability&logical_defect_id=SEAM_FAILURE&classification_status=COMPLETED&linkage_status=LINKED&q=customer+text&feedback_text=private+text&unexpected=value");
    expect(state.view).toBe("feedback");
    expect(state.feedback).toEqual({
      page: 4, page_size: 25, sort_by: "source_record_id", sort_order: "asc", feedbackId: "fdb-123",
      source_type: "RETURN", product_id: "P:1", supplier_id: "SUP-1", batch_id: "B-2",
      from_utc: "2026-12-01T00:00:00.000Z", to_utc: "2026-12-12T00:00:00.000Z",
      category_code: "material_durability", logical_defect_id: "SEAM_FAILURE",
      classification_status: "COMPLETED", linkage_status: "LINKED",
    });
    const serialized = serializeWorkspaceRoute(state);
    expect(serialized).toContain("view=feedback");
    expect(serialized).toContain("feedbackId=fdb-123");
    expect(serialized).toContain("classification_status=COMPLETED");
    expect(serialized).not.toMatch(/q=|feedback_text|customer|private|unexpected/);
  });
});
