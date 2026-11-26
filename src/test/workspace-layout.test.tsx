import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFERENCES, parsePreferences, ResizeHandle } from "@/components/app/WorkspaceControls";

afterEach(cleanup);
describe("Workspace preferences", () => {
  it("restores saved sizes and navigation collapse", () => {
    const saved = { ...DEFAULT_PREFERENCES, sidebar: 280, analyst: 560, textSize: 115, collapsed: true };
    expect(parsePreferences(JSON.stringify(saved))).toEqual(saved);
  });
  it("falls back safely for corrupted or out-of-range storage", () => {
    expect(parsePreferences("bad json")).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences(JSON.stringify({ ...DEFAULT_PREFERENCES, analyst: -1 }))).toEqual(DEFAULT_PREFERENCES);
  });
  it("allows keyboard resizing without exceeding bounds", () => {
    const change = vi.fn();
    render(<ResizeHandle label="Resize panel" value={310} min={192} max={320} onChange={change} />);
    fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowRight" });
    expect(change).toHaveBeenCalledWith(320);
  });
  it("reverses the drag direction for the right panel", () => {
    const change = vi.fn();
    render(<ResizeHandle label="Resize panel" value={400} min={320} max={640} reverse onChange={change} />);
    fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowLeft" });
    expect(change).toHaveBeenCalledWith(416);
  });
});