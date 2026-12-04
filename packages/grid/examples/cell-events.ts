/**
 * Cell events
 *
 * React to the pointer on value cells, row headers, column headers and the corner, and compare what the user selects.
 *
 * The table shows the monthly revenue of six countries in two regions, with the months under their quarters. When
 * the pointer moves onto a cell, a line above the table tells what the cell is. A click selects a cell or a header,
 * and a panel shows its value or its total. A second click of the same kind compares the two, for example "Asia is
 * 84% of Europe". Two value cells compare only in the same month: a click on a cell in another month starts a new
 * selection. A click on a selected item removes it. A click on a row header after a column header, or on a header
 * after a value cell, starts a new selection. A click on the corner clears the selection. A log next to the table
 * shows the last events and their payload.
 */
import Grid, { PivotDataViewModel } from "@superplot/grid/renderer";
import type { CellEventPayload, FacetData } from "@superplot/grid/renderer";

const regions = ["Europe", "Europe", "Europe", "Asia", "Asia", "Asia"];
const countries = ["Germany", "France", "Spain", "Japan", "India", "China"];
const quarters = ["Q1", "Q1", "Q1", "Q2", "Q2", "Q2", "Q3", "Q3", "Q3", "Q4", "Q4", "Q4"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The grid merges equal labels that are next to each other in one facet level. So each region repeats for each of
// its countries, and each quarter for each of its months.
const rowFacets: FacetData = [regions, countries];
const columnFacets: FacetData = [quarters, months];

// The viewmodel takes data column by column, so each array is one month with one value for each country.
const countrySize = [1.4, 1.1, 0.8, 1.2, 0.9, 1.3];
const data = months.map((_, m) => countries.map((_, c) => Math.round(1000 * countrySize[c] * (0.85 + ((m * 7 + c * 5) % 9) / 20))));

const sumRows = (from: number, to: number) => {
  let total = 0;
  for (const column of data) for (let r = from; r <= to; r++) total += column[r];
  return total;
};
const sumCols = (from: number, to: number) => {
  let total = 0;
  for (let c = from; c <= to; c++) for (const value of data[c]) total += value;
  return total;
};
const format = (value: number) => value.toLocaleString("en-US");

// One selected item: a value cell, the rows of a row header, or the columns of a column header.
type Selection = { key: string; kind: "value" | "rows" | "cols"; label: string; total: number; from: number; to: number; col?: number };

// Steps:
// 1. Prepare a pivot grid with region and country as row facets, and quarter and month as column facets.
// 2. On cellMouseOver, tell what the cell is in a line above the grid. On cellMouseOut, clear the line.
// 3. On cellClick, select the cell or the header, or remove it when it is already selected. The corner clears all.
// 4. Show the selection with the grid's highlights, and its value, total or comparison in a panel.
// 5. Log the last events and their payload next to the grid.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box", fontSize: "13px" });

  // The grid must not move when the lines above it change. Each line keeps a fixed height of one line, and a text
  // too long for the width ends with an ellipsis instead of wrapping to a second line.
  const LINE_STYLE = "flex: none; height: 1.5em; line-height: 1.5em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;";
  const info = document.createElement("div");
  info.style.cssText = LINE_STYLE;
  const panel = document.createElement("div");
  panel.style.cssText = `${LINE_STYLE} font-weight: 600;`;
  const body = document.createElement("div");
  body.style.cssText = "flex: 1; min-height: 0; display: flex; gap: 8px;";
  const mountPoint = document.createElement("div");
  mountPoint.style.cssText = "flex: 1; min-width: 0; border: 1px solid color-mix(in srgb, currentColor 15%, transparent);";
  const log = document.createElement("pre");
  log.style.cssText = "width: 260px; margin: 0; padding: 6px; overflow: auto; font-size: 12px;" +
    " border: 1px solid color-mix(in srgb, currentColor 15%, transparent);";
  body.append(mountPoint, log);
  el.append(info, panel, body);

  const grid = new Grid({ theme: options.theme }, mountPoint, "pivot");
  grid.data = new PivotDataViewModel({ data, columnFacets, rowFacets });
  grid.draw();

  // The log must show what each event carries for each kind of cell. All three events share one payload, and its
  // fields depend on cellType, so the log prints cellType and the fields of that kind.
  const entries: string[] = [];
  const logEvent = (name: string, p: CellEventPayload) => {
    const fields =
      p.cellType === "value" ? `row ${p.row} col ${p.col}` :
        p.cellType === "row-facet" ? `level ${p.level} rows ${p.row}-${p.toRow}` :
          p.cellType === "column-facet" ? `level ${p.level} cols ${p.col}-${p.toCol}` :
            p.cellType === "header" ? `level ${p.level} track ${p.trackIndex}` :
              `${p.side} ${p.index}`;
    entries.unshift(`${name.padEnd(13)} ${p.cellType} ${fields}`);
    entries.length = Math.min(entries.length, 8);
    log.textContent = entries.join("\n");
  };

  // The line must tell what is under the pointer and clear when the pointer leaves. The grid emits cellMouseOut
  // before the next cellMouseOver, so the line never shows the cell before. A header reports its whole span, so the
  // line can tell how many rows or columns it covers, also when part of it is out of view.
  grid.on("cellMouseOver", (p) => {
    logEvent("cellMouseOver", p);
    if (p.cellType === "value") info.textContent = `${countries[p.row]}, ${months[p.col]}: ${format(data[p.col][p.row])}`;
    else if (p.cellType === "row-facet") info.textContent = `${rowFacets[p.level][p.row]}: ${p.toRow - p.row + 1} ${p.level === 0 ? "countries" : "country"}`;
    else if (p.cellType === "column-facet") info.textContent = `${columnFacets[p.level][p.col]}: ${p.toCol - p.col + 1} ${p.level === 0 ? "months" : "month"}`;
    else if (p.cellType === "header") info.textContent = "Click to clear the selection.";
  });
  grid.on("cellMouseOut", (p) => {
    logEvent("cellMouseOut", p);
    info.textContent = "";
  });

  // The selection must show in the grid. Highlights of one kind add up, and a highlight of another kind clears them,
  // which matches the rule that only items of one kind compare. A header selects its rows or columns as row or
  // column highlights, one for each row or column, because a range highlight clears every other highlight. Two
  // selections can share a row, for example Europe and Germany, so the highlights are set again from the selection
  // on each change, and removing one selection does not remove the row of the other.
  let selection: Selection[] = [];
  function showSelection() {
    grid.clearAllHighlights();
    for (const s of selection) {
      if (s.kind === "value") grid.highlightCellByDataIndex(s.from, s.col!);
      for (let i = s.from; i <= s.to && s.kind !== "value"; i++) {
        if (s.kind === "rows") grid.highlightRowByDataIndex(i);
        else grid.highlightColumnByDataIndex(i);
      }
    }
    const [a, b] = selection;
    if (!a) panel.textContent = "Click a cell, a row header or a column header.";
    else if (!b) panel.textContent = `${a.label}: ${format(a.total)}`;
    else panel.textContent = `${b.label} (${format(b.total)}) is ${Math.round((b.total / a.total) * 100)}% of ${a.label} (${format(a.total)})`;
  }

  // A second item compares with the first only when it is of the same kind, and for value cells only in the same
  // month. Any other click starts a new selection.
  function select(item: Selection) {
    const index = selection.findIndex((s) => s.key === item.key);
    if (index >= 0) {
      selection.splice(index, 1);
    } else {
      const first = selection[0];
      const comparable = first && selection.length === 1 && first.kind === item.kind && (item.kind !== "value" || first.col === item.col);
      selection = comparable ? [first, item] : [item];
    }
    showSelection();
  }

  grid.on("cellClick", (p) => {
    logEvent("cellClick", p);
    if (p.cellType === "value") {
      select({ key: `v${p.row}:${p.col}`, kind: "value", label: `${countries[p.row]} ${months[p.col]}`, total: data[p.col][p.row], from: p.row, to: p.row, col: p.col });
    } else if (p.cellType === "row-facet") {
      select({ key: `r${p.level}:${p.row}`, kind: "rows", label: String(rowFacets[p.level][p.row]), total: sumRows(p.row, p.toRow), from: p.row, to: p.toRow });
    } else if (p.cellType === "column-facet") {
      select({ key: `c${p.level}:${p.col}`, kind: "cols", label: String(columnFacets[p.level][p.col]), total: sumCols(p.col, p.toCol), from: p.col, to: p.toCol });
    } else if (p.cellType === "header") {
      selection = [];
      showSelection();
    }
  });

  showSelection();
  return () => el.replaceChildren();
}
