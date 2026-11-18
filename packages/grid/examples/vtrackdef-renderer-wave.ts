/**
 * Column renderer wave
 *
 * Change the renderer of one column at a time through `vTrackDefs`, staggered into a wave.
 *
 * `vTrackDefs` is indexed by column position, so a column is configured by its index. To change a
 * renderer at runtime, pass new `options.vTrackDefs` to `updateData` with the same data, assign the
 * viewmodel to `grid.data` again and draw.
 *
 * - Each column gets a highlight renderer that fades vertical lines on both sides of its cells over 1.25 seconds.
 * - After 1.25 seconds the column goes back to the default renderer, by setting its entry back to `{}`.
 * - Columns start 200ms apart, so the highlight moves across the grid as a wave.
 */
import Grid, { FlattenedDataViewModel, textRenderer } from "@superplot/grid/renderer";
import type { CellRenderer, FacetData, VTrackDef } from "@superplot/grid/renderer";

const HIGHLIGHT_MS = 1250;
const STAGGER_MS = 200;

const BUTTON_STYLES = `
.example-button { font: inherit; color: inherit; background: color-mix(in srgb, currentColor 8%, transparent); border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; padding: 4px 10px; cursor: pointer; transition: background-color 120ms; }
.example-button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 16%, transparent); }
.example-button:active:not(:disabled) { background: color-mix(in srgb, currentColor 24%, transparent); }
.example-button:disabled { opacity: 0.5; cursor: default; }
`;

const columnFacets: FacetData = [["Name", "Region", "Revenue", "Cost"]];

const data = [
  ["Alice", "Bob", "Carol", "Dan", "Erin", "Frank", "Grace", "Heidi"],
  ["Europe", "Asia", "Europe", "North America", "Asia", "Europe", "South America", "North America"],
  [8150, 6420, 9310, 3870, 7020, 5530, 4410, 8890],
  [3200, 2870, 4100, 1650, 3010, 2240, 1980, 3760],
];

// A renderer draws one cell, so the column-wide highlight is the same short animation on every cell of the
// column. The shadows sit only on the left and right edges, so the stacked cells read as two vertical bars
// down the column. The fade is a Web Animation on the cell, so the example needs no stylesheet of its own.
//
// The grid redraws every highlighted column each time the next column starts, which runs this renderer
// again. Starting the animation at a negative delay, measured from when the column started, keeps the fade
// at the right point instead of flashing again from the beginning.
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

export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const color = options.theme === "dark" ? "#4ade80" : "#16a34a";

  // The toolbar and the grid share the host element. The grid gets its own child element because it
  // attaches a shadow root to the element it mounts on, and it takes the height left under the toolbar.
  // Only layout properties are set on the host element, so its own size and border stay as they are.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  // Hover, pressed and disabled feedback needs pseudo-classes, which inline styles cannot express, so the
  // button styles come from a style element. The controls live outside the grid's shadow root, so a style
  // element in the host element reaches them.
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

  // The viewmodel keeps one long-lived instance, so a renderer change is a config update on it rather than a
  // new viewmodel. Every change sends the full `vTrackDefs` array, with the same data, and redraws so the
  // column picks up its new renderer. The log line names the column that just changed.
  const vTrackDefs: VTrackDef[] = data.map(() => ({}));
  const timers: ReturnType<typeof setTimeout>[] = [];

  function setRenderer(col: number, def: VTrackDef, message: string) {
    vTrackDefs[col] = def;
    viewModel.updateData({ data, columnFacets, options: { vTrackDefs: [...vTrackDefs] } });
    grid.data = viewModel;
    grid.draw();
    log.textContent = message;
  }

  // The wave is two timers per column: one swaps in the highlight renderer, one restores the default renderer
  // 1.25 seconds later. Offsetting each column by 200ms makes the highlights overlap and move left to right.
  // The button stays disabled until the last column is restored, so a second wave cannot interleave with it.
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
