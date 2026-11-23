/**
 * Column renderer wave
 *
 * Change the renderer of one column at a time, staggered into a wave.
 *
 * The table shows sales people with their region, revenue and cost. A button above the table starts the wave. Each
 * column in turn gets two vertical bars, one on each side, that fade out over 1.25 seconds. Then the column goes
 * back to its usual look. The columns start 200ms apart, so the bars move across the table from left to right.
 *
 * A line next to the button names the column that changed last. The button stays off until the wave ends.
 */
import Grid, { FlattenedDataViewModel, textRenderer } from "@superplot/grid/renderer";
import type { CellRenderer, FacetData, VTrackDef } from "@superplot/grid/renderer";

// Each column shows the highlight for HIGHLIGHT_MS. The next column starts STAGGER_MS later.
const HIGHLIGHT_MS = 1250;
const STAGGER_MS = 200;

// Hover, pressed and disabled feedback needs pseudo-classes. Inline styles cannot express them, so
// the styles come from a style element.
const BUTTON_STYLES = `
.example-button { font: inherit; color: inherit; background: color-mix(in srgb, currentColor 8%, transparent); border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; padding: 4px 10px; cursor: pointer; transition: background-color 120ms; }
.example-button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 16%, transparent); }
.example-button:active:not(:disabled) { background: color-mix(in srgb, currentColor 24%, transparent); }
.example-button:disabled { opacity: 0.5; cursor: default; }
`;

// The data stays the same for the full wave. Only the renderers change.
const columnFacets: FacetData = [["Name", "Region", "Revenue", "Cost"]];

const data = [
  ["Alice", "Bob", "Carol", "Dan", "Erin", "Frank", "Grace", "Heidi"],
  ["Europe", "Asia", "Europe", "North America", "Asia", "Europe", "South America", "North America"],
  [8150, 6420, 9310, 3870, 7020, 5530, 4410, 8890],
  [3200, 2870, 4100, 1650, 3010, 2240, 1980, 3760],
];

// The full column must show two vertical bars. A cell renderer draws one cell, so each cell of the column runs the
// same fade. The shadows are only on the left and right edges, so the stacked cells show as two bars.
//
// The fade must not start again in the middle. The grid runs the renderer again on each draw, and each new column
// causes a draw. So the fade starts at a negative delay, measured from the time the column started.
function highlightRenderer(startedAt: number, color: string): CellRenderer<unknown> {
  const sides = (c: string) => `inset 2px 0 0 ${c}, inset -2px 0 0 ${c}`;
  // const sides = (c: string) => `inset 2px 0 0 ${c}, inset -2px 0 0 ${c}, inset 8px 0 8px -6px ${c}, inset -8px 0 8px -6px ${c}`;
  return (value, dataCtx, ctx) => {
    for (const animation of ctx.container.getAnimations()) animation.cancel();
    ctx.container.animate(
      [{ boxShadow: sides(color) }, { boxShadow: sides("transparent") }],
      { duration: HIGHLIGHT_MS, delay: startedAt - performance.now(), easing: "ease-out" },
    );
    return textRenderer(value, dataCtx, ctx);
  };
}

// Steps:
// 1. Prepare a flat grid with a button above it that starts the wave.
// 2. Keep one vTrackDefs array with one entry for each column. A column gets its renderer from its entry.
// 3. Write a cell renderer that fades two vertical bars on the cell, then draws the value with the text renderer.
// 4. On click, start one column every 200ms. Set its entry to the highlight renderer and update the viewmodel options.
// 5. After 1.25 seconds, set the entry back to {} to get the default renderer, and update the viewmodel options.
// 6. Start each fade at the time its column started, so the redraw for the next column does not restart it.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const color = options.theme === "dark" ? "#4ade80" : "#16a34a";

  // The grid attaches a shadow root to the element it mounts on. So the grid gets its own child element, and the
  // toolbar stays outside the shadow root.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  const style = document.createElement("style");
  style.textContent = BUTTON_STYLES;
  const toolbar = document.createElement("div");
  toolbar.style.cssText = "display: flex; align-items: center; gap: 12px; font-size: 13px;";
  const button = document.createElement("button");
  button.className = "example-button";
  button.textContent = "Run highlight wave";
  const log = document.createElement("span");
  log.textContent = "Click the button to start.";
  toolbar.append(button, log);

  const mountPoint = document.createElement("div");
  mountPoint.style.cssText = "flex: 1; min-height: 0; border: 1px solid color-mix(in srgb, currentColor 15%, transparent); border-radius: 8px;";
  el.append(style, toolbar, mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");
  const viewModel = new FlattenedDataViewModel({ data, columnFacets });
  grid.data = viewModel;
  grid.draw();

  // Each column must change its renderer while the other columns keep theirs. A vTrackDef sets the renderer of one
  // column by its index, and an empty entry gives the default renderer. So the example keeps one entry for each
  // column, and each update sends the full array as options. Only the timers change it, so it lives in mount.
  const vTrackDefs: VTrackDef[] = data.map(() => ({}));
  const timers: ReturnType<typeof setTimeout>[] = [];

  function setRenderer(col: number, def: VTrackDef, message: string) {
    vTrackDefs[col] = def;
    viewModel.updateData({ data, columnFacets, options: { vTrackDefs: [...vTrackDefs] } });
    grid.data = viewModel;
    grid.draw();
    log.textContent = message;
  }

  // The highlights must overlap and move from left to right, so each column starts 200ms after the column before
  // it. Two waves must not mix, so the button stays disabled until the last column has its default renderer again.
  button.addEventListener("click", () => {
    button.disabled = true;
    columnFacets[0].forEach((name, col) => {
      timers.push(setTimeout(() => {
        setRenderer(col, { renderer: highlightRenderer(performance.now(), color) }, `Editing column ${col} (${name}): highlight renderer`);
      }, col * STAGGER_MS));
      timers.push(setTimeout(() => {
        setRenderer(col, {}, `Editing column ${col} (${name}): default renderer`);
        if (col === data.length - 1) button.disabled = false;
      }, col * STAGGER_MS + HIGHLIGHT_MS));
    });
  });

  return () => {
    for (const timer of timers) clearTimeout(timer);
    el.replaceChildren();
  };
}
