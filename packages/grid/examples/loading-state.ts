/**
 * Loading state
 *
 * Show a loading surface while the data is in transit, with the default loading renderer or a custom one.
 *
 * The table shows product sales by region. When the example opens, the grid shows the loading surface for about
 * 1.5 seconds, then the rows. "Reload data" clears the rows, shows the loading surface again, and loads the rows
 * again after the same wait. Two buttons above the table select the loading surface. "Default" shows the grid's
 * shimmering table skeleton. "Custom" shows a progress bar with a moving stripe and a "Loading rows" label. The
 * selected surface shows on every load after the click.
 */
import Grid, { FlattenedDataViewModel } from "@superplot/grid/renderer";
import type { FacetData, LoadingRenderer } from "@superplot/grid/renderer";

const LOAD_DELAY_MS = 1500;

// Hover, pressed, disabled and selected feedback needs pseudo-classes. Inline styles cannot express them, so the
// styles come from a style element.
const BUTTON_STYLES = `
.example-button { font: inherit; color: inherit; background: color-mix(in srgb, currentColor 8%, transparent); border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; padding: 4px 10px; cursor: pointer; transition: background-color 120ms; }
.example-button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 16%, transparent); }
.example-button:active:not(:disabled) { background: color-mix(in srgb, currentColor 24%, transparent); }
.example-button:disabled { opacity: 0.5; cursor: default; }
.example-button[aria-pressed="true"] { background: color-mix(in srgb, currentColor 24%, transparent); font-weight: 600; }
.example-button-group { display: inline-flex; }
.example-button-group .example-button { border-radius: 0; }
.example-button-group .example-button + .example-button { border-left-width: 0; }
.example-button-group .example-button:first-child { border-radius: 4px 0 0 4px; }
.example-button-group .example-button:last-child { border-radius: 0 4px 4px 0; }
`;

// The loading surface sits inside the grid's shadow root, so styles from the host page do not reach it. The custom
// renderer puts its own style element in the container. The colors come from the theme tokens on the container, so
// the surface follows the light and dark theme.
const PROGRESS_STYLES = `
.progress { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: var(--value-background-color); color: var(--value-text-color); font: 13px system-ui, sans-serif; }
.progress-track { width: min(320px, 70%); height: 8px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, currentColor 12%, transparent); }
.progress-bar { width: 40%; height: 100%; border-radius: 999px; background: repeating-linear-gradient(45deg, #ffd21e 0 10px, #ff9d00 10px 20px); background-size: 28px 28px; animation: progress-slide 1.2s ease-in-out infinite, progress-stripes 0.6s linear infinite; }
@keyframes progress-slide { 0% { transform: translateX(-100%); } 100% { transform: translateX(250%); } }
@keyframes progress-stripes { to { background-position: 28px 0; } }
`;

const columnFacets: FacetData = [["Product", "Region", "Units", "Revenue"]];

const products = ["Laptop", "Monitor", "Keyboard", "Mouse", "Headset", "Webcam", "Dock", "Tablet"];
const regions = ["Europe", "Asia", "North America", "South America"];

// The example has no server. A timer stands in for the request, so the loading surface shows for a known time.
function fetchRows() {
  const rows = products.flatMap((product, p) => regions.map((region, r) => ({ product, region, units: 40 + ((p * 7 + r * 13) % 60) })));
  const params = {
    data: [rows.map((row) => row.product), rows.map((row) => row.region), rows.map((row) => row.units), rows.map((row) => row.units * 120)],
    columnFacets,
  };
  return new Promise<typeof params>((resolve) => setTimeout(() => resolve(params), LOAD_DELAY_MS));
}

// The custom surface draws its own markup into the container that the grid gives it. The grid calls the renderer
// once and then only hides and shows the container. So the animation runs again on each reload with no new call.
const progressRenderer: LoadingRenderer = ({ container }) => {
  const style = document.createElement("style");
  style.textContent = PROGRESS_STYLES;
  const surface = document.createElement("div");
  surface.className = "progress";
  surface.innerHTML = "<div class=\"progress-track\"><div class=\"progress-bar\"></div></div><div>Loading rows</div>";
  container.append(style, surface);
};

// Steps:
// 1. Prepare a flat grid with a blank viewmodel, and a toolbar with two loading surface buttons and a reload button.
// 2. Draw the blank viewmodel. The grid shows the loading surface.
// 3. When the rows arrive, update the viewmodel, set it on the grid again and draw.
// 4. On reload, reset the viewmodel, set it on the grid and draw to show the loading surface, then load the rows.
// 5. On a loading surface button, make a new grid with that loadingRenderer, set the same viewmodel and draw it.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  // The grid attaches a shadow root to the element it mounts on. So the grid gets its own child element, and the
  // toolbar stays outside the shadow root. The style element in the host element can then reach the buttons.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  const style = document.createElement("style");
  style.textContent = BUTTON_STYLES;
  const toolbar = document.createElement("div");
  toolbar.style.cssText = "display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 13px;";
  const group = document.createElement("div");
  group.className = "example-button-group";
  const makeButton = (label: string, parent: HTMLElement) => {
    const button = document.createElement("button");
    button.className = "example-button";
    button.textContent = label;
    parent.append(button);
    return button;
  };
  const defaultButton = makeButton("Default", group);
  const customButton = makeButton("Custom", group);
  toolbar.append(group);
  const reloadButton = makeButton("Reload data", toolbar);
  const status = document.createElement("span");
  toolbar.append(status);

  const gridArea = document.createElement("div");
  gridArea.style.cssText = "flex: 1; min-height: 0; display: flex; border: 1px solid color-mix(in srgb, currentColor 15%, transparent);";
  el.append(style, toolbar, gridArea);

  // The grid must show the loading surface before the first rows arrive. A blank viewmodel has no data, and a draw
  // with it shows the loading surface. The same viewmodel then takes the rows through updateData.
  const viewModel = FlattenedDataViewModel.createBlank();

  // The user switches the loading surface while the example runs. The grid takes loadingRenderer only in its
  // config, and one grid owns its mount point for its life. So a switch makes a new mount point and a new grid,
  // and sets the same viewmodel on it.
  let grid: Grid;
  function createGrid(loadingRenderer: LoadingRenderer | undefined) {
    const mountPoint = document.createElement("div");
    mountPoint.style.cssText = "flex: 1; min-width: 0;";
    gridArea.replaceChildren(mountPoint);
    grid = new Grid(loadingRenderer ? { theme: options.theme, loadingRenderer } : { theme: options.theme }, mountPoint, "flat");
    grid.data = viewModel;
    grid.draw();
    defaultButton.setAttribute("aria-pressed", String(!loadingRenderer));
    customButton.setAttribute("aria-pressed", String(!!loadingRenderer));
  }

  // Reload must show the loading surface while the rows are in transit. reset makes the viewmodel blank again, so
  // the next draw shows the loading surface. When the rows arrive, the viewmodel is set on the grid again, because
  // the grid measures the new rows when the viewmodel is set.
  function load() {
    reloadButton.disabled = true;
    status.textContent = "Loading rows...";
    viewModel.reset();
    grid.data = viewModel;
    grid.draw();
    fetchRows().then((params) => {
      viewModel.updateData(params);
      grid.data = viewModel;
      grid.draw();
      reloadButton.disabled = false;
      status.textContent = `Loaded ${viewModel.numRows} rows.`;
    });
  }

  createGrid(undefined);
  load();

  defaultButton.addEventListener("click", () => createGrid(undefined));
  customButton.addEventListener("click", () => createGrid(progressRenderer));
  reloadButton.addEventListener("click", load);

  return () => el.replaceChildren();
}
