import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ActionButton } from "./ActionButton";
import { LiveAnnouncerProvider, SkipLink, useAnnounce } from "./AccessibilityFoundation";
import { DisabledControlReason } from "./DisabledControlReason";
import { JobIdentifierLink } from "./JobIdentifierLink";
import { StatusBadge, type StatusTone } from "./StatusBadge";
import { tokens } from "../../theme/tokens";
import { Checkbox, FormControl, FormControlLabel, InputLabel, MenuItem, Select, TextField } from "@mui/material";

afterEach(() => cleanup());

describe("ActionButton", () => {
  it.each([
    ["primary", "contained", "primary"],
    ["secondary", "outlined", "secondary"],
    ["tertiary", "text", "inherit"],
    ["destructive", "outlined", "error"],
    ["disabled", "text", "inherit"],
  ] as const)("maps %s intent to its shared treatment", (intent, variant, color) => {
    render(<ActionButton intent={intent}>Save changes</ActionButton>);
    const button = screen.getByRole("button", { name: "Save changes" });
    expect(button).toHaveAttribute("data-intent", intent);
    expect(button).toHaveAttribute("data-variant", variant);
    expect(button).toHaveAttribute("data-color", color);
    expect(button).toHaveStyle({ minHeight: "40px", minWidth: "40px", whiteSpace: "nowrap" });
    if (intent === "disabled") expect(button).toBeDisabled();
  });

  it("keeps a disabled action native and exposes its reason on keyboard focus and hover", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <form onSubmit={(event) => event.preventDefault()}>
        <input aria-label="Required input" />
        <ActionButton type="submit" intent="primary" disabled disabledReason="Select a CSV file before previewing." onClick={onClick}>
          Create preview
        </ActionButton>
      </form>,
    );
    const button = screen.getByRole("button", { name: "Create preview" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-describedby");
    expect(document.getElementById(button.getAttribute("aria-describedby") ?? "")).toHaveTextContent("Select a CSV file before previewing.");

    await user.tab();
    await user.tab();
    const reasonGroup = screen.getByRole("group", { name: /Create preview unavailable/ });
    expect(reasonGroup).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Select a CSV file before previewing.");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("preserves download links and explains blocked links without leaving a live destination", async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(
      <ActionButton component="a" href="/samples/reviews.csv" download intent="tertiary">Download sample</ActionButton>,
    );
    const enabledLink = screen.getByRole("link", { name: "Download sample" });
    expect(enabledLink).toHaveAttribute("href", "/samples/reviews.csv");
    expect(enabledLink).toHaveAttribute("download");

    rerender(<ActionButton component="a" href="/samples/reviews.csv" download intent="tertiary" disabled disabledReason="Wait for confirmation to finish.">Download sample</ActionButton>);
    const blockedAnchor = container.querySelector("a");
    expect(blockedAnchor).toHaveAttribute("aria-disabled", "true");
    expect(blockedAnchor).not.toHaveAttribute("href");
    await user.tab();
    expect(screen.getByRole("group", { name: /Download sample unavailable/ })).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Wait for confirmation to finish.");
  });

  it("exposes loading and error states while preserving focus-visible distinction from hover", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(<ActionButton intent="primary" onClick={onClick}>Run search</ActionButton>);
    const button = screen.getByRole("button", { name: "Run search" });
    expect(button).not.toHaveAttribute("aria-busy");
    fireEvent.mouseOver(button);
    expect(button).not.toHaveClass("Mui-focusVisible");
    await user.tab();
    expect(button).toHaveFocus();
    expect(button).toHaveClass("Mui-focusVisible");
    expect(getComputedStyle(button).outlineWidth).toBe("3px");
    await user.click(button);
    expect(onClick).toHaveBeenCalledOnce();

    rerender(<ActionButton intent="primary" loading>Searching…</ActionButton>);
    const loadingButton = screen.getByRole("button", { name: "Searching…" });
    expect(loadingButton).toBeDisabled();
    expect(loadingButton).toHaveAttribute("aria-busy", "true");
    expect(loadingButton.querySelector('[aria-hidden="true"]')).not.toBeNull();

    rerender(<ActionButton intent="destructive" errorState>Retry</ActionButton>);
    const errorButton = screen.getByRole("button", { name: "Retry" });
    expect(errorButton).toHaveAttribute("data-error-state", "true");
  });
});

describe("StatusBadge", () => {
  it.each(["success", "warning", "error", "neutral"] as const)("shows a text and icon cue for %s", (tone: StatusTone) => {
    render(<StatusBadge tone={tone}>Status label</StatusBadge>);
    const label = screen.getByText("Status label");
    const badge = label.closest("[data-status-tone]");
    expect(badge).toHaveAttribute("data-status-tone", tone);
    expect(badge).toHaveStyle({ color: tokens.status[tone].foreground, backgroundColor: tokens.status[tone].background });
    expect(badge?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("shared WCAG primitives", () => {
  it("keeps disabled form controls disabled and exposes their reason on keyboard focus", async () => {
    const user = userEvent.setup();
    render(
      <>
        <DisabledControlReason disabled label="Taxonomy version" reason="Choose an analysis engine first.">
          <TextField label="Taxonomy version" disabled />
        </DisabledControlReason>
        <DisabledControlReason disabled label="Processing mode" reason="Finish preview validation first.">
          <FormControl disabled>
            <InputLabel id="processing-mode-label">Processing mode</InputLabel>
            <Select labelId="processing-mode-label" label="Processing mode" value="" disabled>
              <MenuItem value=""><em>Choose a processing mode</em></MenuItem>
            </Select>
          </FormControl>
        </DisabledControlReason>
        <DisabledControlReason disabled label="Synthetic-data acknowledgement" reason="Choose Local Hybrid processing first.">
          <FormControlLabel
            control={<Checkbox checked={false} disabled />}
            label="I acknowledge this file contains synthetic data."
          />
        </DisabledControlReason>
      </>,
    );
    expect(screen.getByRole("textbox", { name: "Taxonomy version" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Processing mode" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("checkbox", { name: "I acknowledge this file contains synthetic data." })).toBeDisabled();
    await user.tab();
    expect(screen.getByRole("group", { name: /Taxonomy version unavailable/ })).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Choose an analysis engine first.");
    await user.tab();
    expect(screen.getByRole("group", { name: /Processing mode unavailable/ })).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Finish preview validation first.");
    await user.tab();
    expect(screen.getByRole("group", { name: /Synthetic-data acknowledgement unavailable/ })).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Choose Local Hybrid processing first.");
  });

  it("labels and disables already-assigned Select options", () => {
    render(
      <FormControl>
        <InputLabel id="mapping-label">Canonical field for source column 2</InputLabel>
        <Select open labelId="mapping-label" label="Canonical field for source column 2" value="REVIEW_TEXT" onChange={() => undefined}>
          <MenuItem value="REVIEW_TEXT" disabled>REVIEW_TEXT (required) (already assigned)</MenuItem>
        </Select>
      </FormControl>,
    );
    const assignedOption = screen.getByRole("option", { name: "REVIEW_TEXT (required) (already assigned)" });
    expect(assignedOption).toHaveAttribute("aria-disabled", "true");
  });

  it("provides one polite live announcer for updates", async () => {
    const user = userEvent.setup();
    function AnnounceButton() {
      const announce = useAnnounce();
      return (
        <>
          <button onClick={() => announce("Filters updated. Three results.")}>Announce three results</button>
          <button onClick={() => announce("Filters updated. One result.")}>Announce one result</button>
        </>
      );
    }

    render(<LiveAnnouncerProvider><AnnounceButton /></LiveAnnouncerProvider>);
    const statusRegion = screen.getByRole("status");
    await user.click(screen.getByRole("button", { name: "Announce three results" }));
    const announcement = screen.getByText("Filters updated. Three results.");
    expect(statusRegion).toHaveAttribute("role", "status");
    expect(statusRegion).toContainElement(announcement);
    expect(statusRegion).toHaveAttribute("aria-live", "polite");
    expect(statusRegion).toHaveTextContent("Filters updated. Three results.");
    await user.click(screen.getByRole("button", { name: "Announce one result" }));
    expect(screen.getByRole("status")).toBe(statusRegion);
    expect(statusRegion).toHaveTextContent("Filters updated. One result.");
  });

  it("keeps the skip link keyboard reachable and points to the main landmark", async () => {
    const user = userEvent.setup();
    render(<><SkipLink /><main id="main-content" tabIndex={-1}>Main view</main></>);
    const link = screen.getByRole("link", { name: "Skip to main content" });
    await user.tab();
    expect(link).toHaveFocus();
    expect(link).toHaveAttribute("href", "#main-content");
    expect(document.getElementById("main-content")).toBeInTheDocument();
  });

  it("styles job identifiers as accessible, 40px interactive monospace tokens", () => {
    render(<JobIdentifierLink href="/admin/ingestion/previews/prv_1">ing_123</JobIdentifierLink>);
    const link = screen.getByRole("link", { name: "ing_123" });
    expect(link).toHaveAttribute("href", "/admin/ingestion/previews/prv_1");
    expect(link).toHaveAttribute("data-job-identifier", "true");
    expect(link).toHaveStyle({ minHeight: "40px", fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace", textDecoration: "none" });
  });
});
