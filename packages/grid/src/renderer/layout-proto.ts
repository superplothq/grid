import { GridConfig } from "./grid-config";
import { GridDataViewModel } from "./grid-data-viewmodel";
import CellManager from "./cell-manager";

/**
 * The range of the viewmodel's data that the grid is rendering, in column (`x`) and row (`y`) indexes. The indexes
 * are relative to the data the viewmodel holds. `x0` and `y0` are inclusive, `x1` and `y1` are exclusive.
 */
export interface BaseViewModel {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface RenderCtx {
  t1: number;
  hintContentDirty?: boolean;
}

export default abstract class PLayout {
  data: GridDataViewModel | undefined;
  config: GridConfig;
  mountPoint: HTMLElement;
  cellManager: CellManager;
  onBeforeMeasure: (() => void) | null = null;


  constructor(config: GridConfig, mountPoint: HTMLElement, cellManager: CellManager) {
    this.config = config;
    this.mountPoint = mountPoint;
    this.cellManager = cellManager;
  }

  setData(data: GridDataViewModel): void {
    this.data = data;
  }

  abstract calculateViewModel(): BaseViewModel;

  abstract render(viewModel: BaseViewModel, ctx: RenderCtx): void;
}

