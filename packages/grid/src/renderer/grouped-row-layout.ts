import StandardLayout, { CellRenderResult, ViewModel } from "./standard-layout";
import { FlatSliceResult, FacetDataContext, FacetRendererContext, CellToMeasure, BaseSliceResult } from "./types";
import { GridDataViewModel } from "./grid-data-viewmodel";
import { FlattenedDataViewModel } from "./flattened-data-viewmodel";
import { RowTreeInfo } from "./cell-decorators";


export default class GroupedRowLayout extends StandardLayout {
  protected getGridRole(sliceData: BaseSliceResult): "grid" | "treegrid" {
    return (sliceData as FlatSliceResult).rowMeta.length > 0 ? "treegrid" : "grid";
  }

  protected getRowTree(sliceData: BaseSliceResult, sliceRow: number): RowTreeInfo | undefined {
    const meta = (sliceData as FlatSliceResult).rowMeta[sliceRow];
    if (!meta) return undefined;
    return { level: meta.depth + 1, expanded: meta.isLeaf ? undefined : meta.isExpanded };
  }

  protected renderRowFacets(sliceData: BaseSliceResult, viewModel: ViewModel, ctx: { hintContentDirty: boolean | undefined }): CellRenderResult {
    const cellsToMeasure: CellToMeasure[] = [];
    const adjustCells: { cell: HTMLElement; level: number }[] = [];
    const flatSlice = sliceData as FlatSliceResult;
    if (!flatSlice.rowFacets || flatSlice.rowFacets.length === 0) return { cellsToMeasure, adjustCells };

    const numColFacetLevels = this.data!.numColFacetLevels;
    const hintContentDirty = ctx.hintContentDirty;
    const gridRowOffset = viewModel.fixtures.top.length;
    const gridColOffset = viewModel.fixtures.left.length;

    const rowFacetDefs = this.data!.facetDefs.row;

    for (let j = 0; j < flatSlice.rowFacets.length; j++) {
      const meta = flatSlice.rowMeta[j];
      const absoluteRowIndex = numColFacetLevels + viewModel.y0 + j;
      const key = `row-h-0-${absoluteRowIndex}`;

      // the margin-left on cell in css file acompanies this calculation; otherwise with scroll left of css grid layout
      // margin is not respected by browser
      let left = viewModel.fixedLeftVTrackPositions[viewModel.fixedLeftVTrackPositions.length - 1] + meta.depth * 16;
      const extraStyles: Record<string, number | string> = {
        left,
      };
      const [cell, contentDirty] = this.cellLayoutManager.placeCellInDom({
        key,
        role: "rowheader",
        colIndex: gridColOffset + 1,
        gridCol: gridColOffset + 1,
        hintContentDirty,
        cls: ["row-facet", "facet-r-edge", "grouped-row", j === 0 && "row-first", j === flatSlice.rowFacets.length - 1 && "row-last"],
        extraStyles,
      });

      cell.style.setProperty("--depth", String(meta.depth));
      // Without this there is white space between the indented row and grid
      cell.style.boxShadow = `${-meta.depth * 16}px 0px 0px 0px var(--row-facet-background-color)`;

      if (contentDirty) {
        const label = flatSlice.rowFacets[j];
        const rowIndex = viewModel.y0 + j;
        const dataCtx: FacetDataContext = {
          viewModel: this.data!,
          path: (this.data! as FlattenedDataViewModel).getSelectPath(rowIndex),
          level: 0,
          index: rowIndex,
          key,
          ...(meta && { flatMeta: meta }),
        };
        const facetContainer = this.createFacetContainer(cell);
        const rendererCtx: FacetRendererContext = {
          render: (vm: GridDataViewModel) => this.renderWithDataViewModel(vm),
          cell,
          container: facetContainer,
          on: this.cellLayoutManager.listen(cell),
        };
        const { trackRenderer: grpTrackRenderer, styleFns: grpStyleFns } = this.resolveFacetOverrides([label], rowFacetDefs);
        const result = (grpTrackRenderer ?? rowFacetDefs[0].trackRenderer)(label as string, dataCtx, rendererCtx);
        this.populateFacetContainer(cell, facetContainer, result);
        this.applyCellStyleFns(cell, grpStyleFns);
      }

      cell.dataset.cellType = "row-facet";
      cell.dataset.row = String(viewModel.y0 + j);
      cell.dataset.level = "0";
      // Used by changeLeftStickyTrackWidth to shift subsequent track cells' style.left during live drag
      cell.dataset.leftStickyTrackIndex = String(this.numLeftFixtures);
      this.addCellToLayout(gridRowOffset + numColFacetLevels + j, cell);
      adjustCells.push({ cell, level: gridColOffset });
    }
    return { cellsToMeasure, adjustCells };
  }
}
