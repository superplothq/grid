import { CellDecorator } from "./cell-manager";
import { CellRole, PlaceCellOpts } from "./mixins";

// Where a row sits in the tree of a grouped or tree grid.
// - level: how deep the row is, 1 for a top-level row.
// - expanded: whether the row's children are shown; undefined for a row that has no children.
//
//                level  expanded
//   Europe         1     true
//     Germany      2     undefined
//     France       2     undefined
//   Asia           1     false
export interface RowTreeInfo {
  level: number;
  expanded: boolean | undefined;
}

export interface RowContainerConfig {
  key: string;
  track: number;
  extendTo: "end" | "start" | null;
  span: number;
  rowIndex: number;
  tree: RowTreeInfo | undefined;
}

type CellPlacementOpts = Omit<PlaceCellOpts, "key" | "hintContentDirty" | "role" | "colIndex">;

interface AriaCellOpts {
  role: CellRole;
  colIndex?: number;
  extraStyles: { colspan?: number; rowspan?: number };
}

interface AriaRowOpts {
  rowIndex: number;
  tree: RowTreeInfo | undefined;
}

export function setAttr(el: HTMLElement, name: string, value: string | null): void {
  if (value === null) el.removeAttribute(name);
  else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

function spanAttr(span: number | undefined): string | null {
  return span !== undefined && span > 1 ? String(span) : null;
}

export const cellPlacementDecorator: CellDecorator<CellPlacementOpts> = {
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

export const ariaCellDecorator: CellDecorator<AriaCellOpts> = {
  apply: (cell, opts) => {
    const isHidden = opts.role === "hidden";
    const isContent = !isHidden && opts.role !== "none";
    setAttr(cell, "aria-hidden", isHidden ? "true" : null);
    setAttr(cell, "role", isHidden ? null : opts.role);
    setAttr(cell, "aria-colindex", isContent && opts.colIndex !== undefined ? String(opts.colIndex) : null);
    setAttr(cell, "aria-colspan", isContent ? spanAttr(opts.extraStyles.colspan) : null);
    setAttr(cell, "aria-rowspan", isContent ? spanAttr(opts.extraStyles.rowspan) : null);
  },
  clear: (cell) => {
    cell.removeAttribute("aria-hidden");
    cell.removeAttribute("role");
    cell.removeAttribute("aria-colindex");
    cell.removeAttribute("aria-colspan");
    cell.removeAttribute("aria-rowspan");
  },
};

export const ariaRowDecorator: CellDecorator<AriaRowOpts> = {
  apply: (row, opts) => {
    setAttr(row, "role", "row");
    setAttr(row, "aria-rowindex", String(opts.rowIndex));
    const tree = opts.tree;
    setAttr(row, "aria-level", tree ? String(tree.level) : null);
    setAttr(row, "aria-expanded", tree && tree.expanded !== undefined ? String(tree.expanded) : null);
  },
  clear: (row) => {
    row.removeAttribute("aria-rowindex");
    row.removeAttribute("aria-level");
    row.removeAttribute("aria-expanded");
  },
};
