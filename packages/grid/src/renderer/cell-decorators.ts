import { CellDecorator } from "./cell-manager";
import { PlaceCellOpts } from "./mixins";

export interface RowContainerConfig {
  key: string;
  track: number;
  extendTo: "end" | "start" | null;
  span: number;
}

export const cellPlacementDecorator: CellDecorator<PlaceCellOpts> = {
  apply: (cell, opts) => {
    const cellCls = ["cell", ...opts.cls].filter(Boolean).join(" ");
    if (cell.className !== cellCls) {
      cell.className = cellCls;
    }

    const gridCol = opts.extraStyles.colspan
      ? `${opts.gridCol} / span ${opts.extraStyles.colspan}`
      : `${opts.gridCol}`;
    if (cell.style.gridColumn !== gridCol) {
      cell.style.gridColumn = gridCol;
    }
    const gridRowEnd = opts.extraStyles.rowspan ? `span ${opts.extraStyles.rowspan}` : "";
    if (cell.style.gridRowEnd !== gridRowEnd) {
      cell.style.gridRowEnd = gridRowEnd;
    }

    if (opts.extraStyles.top !== undefined) {
      cell.style.top = `${opts.extraStyles.top}px`;
    }
    if (opts.extraStyles.left !== undefined) {
      cell.style.left = `${opts.extraStyles.left}px`;
    }
    if (opts.extraStyles.bottom !== undefined) {
      cell.style.bottom = `${opts.extraStyles.bottom}px`;
    }
    if (opts.extraStyles.right !== undefined) {
      cell.style.right = `${opts.extraStyles.right}px`;
    }
    if (opts.extraStyles.transform !== undefined && cell.style.transform !== opts.extraStyles.transform) {
      cell.style.transform = opts.extraStyles.transform;
    }
    if (opts.extraStyles.width !== undefined) {
      cell.style.width = `${opts.extraStyles.width}px`;
    }
    if (opts.extraStyles.minWidth !== undefined) {
      cell.style.minWidth = `${opts.extraStyles.minWidth}px`;
    }
    if (opts.extraStyles.maxWidth !== undefined) {
      cell.style.maxWidth = `${opts.extraStyles.maxWidth}px`;
    }
  },
  clear: (cell) => {
    cell.className = "";
    cell.style.cssText = "";
    cell.innerHTML = "";
    for (const key of Object.keys(cell.dataset)) {
      delete cell.dataset[key];
    }
  },
};

export const rowPlacementDecorator: CellDecorator<RowContainerConfig> = {
  apply: (row, config) => {
    if (row.className !== "grid-row") row.className = "grid-row";

    const r = config.track;
    let gridRow: string;
    if (config.extendTo === "end") gridRow = `${r + 1} / -1`;
    else if (config.extendTo === "start") gridRow = `1 / ${r + 2}`;
    else gridRow = config.span > 1 ? `${r + 1} / span ${config.span}` : `${r + 1}`;
    if (row.style.gridRow !== gridRow) row.style.gridRow = gridRow;
  },
  clear: (row) => {
    row.style.cssText = "";
  },
};
