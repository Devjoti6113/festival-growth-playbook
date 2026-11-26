import { act, fireEvent, render, screen, cleanup } from "@testing-library/react";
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
  it("keeps resizing while the pointer is far away from the divider, and stops on release", () => {
    const change = vi.fn();
    render(<ResizeHandle label="Resize panel" value={224} min={192} max={320} onChange={change} />);
    const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 500, button: 0 });
    fireEvent(screen.getByRole("separator"), down);
    expect(document.body).toHaveClass("is-resizing");
    act(() => { window.dispatchEvent(new MouseEvent("pointermove", { clientX: 560 })); });
    expect(change).toHaveBeenLastCalledWith(284);
    act(() => { window.dispatchEvent(new MouseEvent("pointermove", { clientX: 900 })); });
    expect(change).toHaveBeenLastCalledWith(320);
    act(() => { window.dispatchEvent(new MouseEvent("pointerup")); });
    expect(document.body).not.toHaveClass("is-resizing");
    change.mockClear();
    act(() => { window.dispatchEvent(new MouseEvent("pointermove", { clientX: 100 })); });
    expect(change).not.toHaveBeenCalled();
  });
  it("starts a drag from the size on screen when the layout shows less than the saved size", () => {
    const change = vi.fn();
    render(<ResizeHandle label="Resize panel" value={640} min={320} max={640} reverse measure={() => 412} onChange={change} />);
    fireEvent(screen.getByRole("separator"), new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 500, button: 0 }));
    act(() => { window.dispatchEvent(new MouseEvent("pointermove", { clientX: 520 })); });
    expect(change).toHaveBeenLastCalledWith(392);
    act(() => { window.dispatchEvent(new MouseEvent("pointerup")); });
  });
  it("resets to the default size on double-click", () => {
    const change = vi.fn();
    render(<ResizeHandle label="Resize panel" value={500} min={320} max={640} defaultValue={360} onChange={change} />);
    fireEvent.doubleClick(screen.getByRole("separator"));
    expect(change).toHaveBeenCalledWith(360);
  });
  it("reverses the drag direction for the right panel", () => {
    const change = vi.fn();
    render(<ResizeHandle label="Resize panel" value={400} min={320} max={640} reverse onChange={change} />);
    fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowLeft" });
    expect(change).toHaveBeenCalledWith(416);
  });
});