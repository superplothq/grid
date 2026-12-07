import { scaleLinear } from "d3-scale";
import { line, curveCatmullRom } from "d3-shape";
import { FacetCellRenderer, FacetHeaderRenderer, ValueCellDataContext } from "./types";
import { CellListenerFn } from "./mixins";

/**
 * DOM-side context for a cell: where to draw and how to recognise the cell again.
 */
export interface RendererContext {
  /** The cell container element to render into. Styles set on it stay until the cell is reused for other content. */
  container: HTMLElement;
  /** Identity of the cell across render cycles. Cells are pooled and reused while scrolling, so a renderer that keeps per-cell state (e.g. a React root mounted on `container`) should store it under this key. */
  key: string;
  /** Adds a DOM listener on the cell. See {@link CellListenerFn}. */
  on: CellListenerFn;
}

/**
 * Draws the content of one data cell. Receives the cell value (already passed through the column's `valueFormatter` when one is set), the data context and the DOM context, and returns what to put in the cell:
 * - a `string` is set as the cell's HTML, so it may contain markup such as an inline SVG
 * - an `HTMLElement` or `HTMLElement[]` replaces the cell's children
 * - `void` (undefined) means the renderer has taken ownership of `ctx.container` and
 *   rendered into it itself, e.g. through a React root (createRoot)
 *
 * The renderer runs for every visible cell whose content changed on each render cycle, so keep it cheap. It also runs once per column off-screen to measure cell height and width.
 *
 * @example
 * ```ts
 * // fills the cell background proportionally to the column's min/max, then prints the value
 * const heatRenderer: CellRenderer<number> = (value, dataCtx, ctx) => {
 *   const range = dataCtx.viewModel.metadata.getValueColumnMeta(dataCtx.colIndex);
 *   const pct = range ? Math.round(100 * (value - range.min) / (range.max - range.min)) : 0;
 *   ctx.container.style.background = `linear-gradient(90deg, #cfe8ff ${pct}%, transparent ${pct}%)`;
 *   return String(value);
 * };
 *
 * const options: GridDataViewModelOptions = {
 *   vTrackDefs: [{}, { renderer: heatRenderer }],
 * };
 * ```
 * @typeParam T - The type of the value this renderer accepts.
 */
export type CellRenderer<T> = (data: T, dataCtx: ValueCellDataContext, ctx: RendererContext) => string | HTMLElement | HTMLElement[] | void;

export const defaultFacetRenderer: FacetCellRenderer = (data) => {
  return data == null ? "" : String(data);
};

export const defaultFacetHeaderRenderer: FacetHeaderRenderer = (text) => {
  return text ?? "";
};

export const textRenderer: CellRenderer<unknown> = (data, _dataCtx, ctx) => {
  ctx.container.style.display = "inline-block";
  ctx.container.style.overflow = "hidden";
  ctx.container.style.textOverflow = "ellipsis";
  ctx.container.style.whiteSpace = "nowrap";
  return data == null ? "" : String(data);
};

export interface CellConfig {}

export interface ChartConfig extends CellConfig {
  chartType: "line" | "bar";
  minWidth: number;
  minHeight: number;
  padding: number;
  color: string;
  strokeWidth: number;
}

export const defaultChartConfig: ChartConfig = {
  chartType: "line",
  minWidth: 80,
  minHeight: 20,
  padding: 4,
  color: "#1976d2",
  strokeWidth: 2,
};

export type CellWithConfigRenderer<C extends CellConfig, T> = (config: Partial<C>) => CellRenderer<T>;

export const createChartRenderer: CellWithConfigRenderer<ChartConfig, number[]> = (config) => {
  const mergedConfig = { ...defaultChartConfig, ...config };
  const { chartType, minWidth, minHeight, padding, color, strokeWidth } = mergedConfig;

  // Separate bar / line etc rendering
  return (data: number[], _dataCtx: ValueCellDataContext, ctx: RendererContext): string => {
    ctx.container.style.justifyContent = "center";
    ctx.container.style.padding = "0";
    if (!data || data.length === 0) return "";

    const width = minWidth;
    const height = minHeight;
    const innerWidth = width - padding * 2;
    const innerHeight = height - padding * 2;

    const minVal = Math.min(...data);
    const maxVal = Math.max(...data);
    const range = maxVal - minVal || 1;

    const xScale = scaleLinear()
      .domain([0, data.length - 1])
      .range([padding, width - padding]);

    const yScale = scaleLinear()
      .domain([minVal - range * 0.1, maxVal + range * 0.1])
      .range([height - padding, padding]);

    let pathD = "";

    if (chartType === "line") {
      const lineGenerator = line<number>()
        .x((_, i) => xScale(i))
        .y((d) => yScale(d))
        .curve(curveCatmullRom);

      pathD = lineGenerator(data) || "";

      return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <path d="${pathD}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" />
      </svg>`;
    } else {
      const barWidth = innerWidth / data.length * 0.8;
      const barGap = innerWidth / data.length * 0.1;

      const bars = data.map((d, i) => {
        const x = padding + (innerWidth / data.length) * i + barGap;
        const barHeight = ((d - minVal) / range) * innerHeight || 1;
        const y = height - padding - barHeight;
        return `<rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" fill="${color}" />`;
      }).join("");

      return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        ${bars}
      </svg>`;
    }
  };
};

