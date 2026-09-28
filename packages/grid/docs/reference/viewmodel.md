---
title: DataViewModel 
description: The bridge contract between a datamodel and the renderer - a thin, render-ready structure the grid slices into for the visible viewport.
---

- `DataViewModel` is render ready data structure that layout uses to render the grid.
- Hiearchy
    - `PivotDataViewModel extends GridDataViewModel` viewmodel for pivot grids
    - `FlattenedDataViewModel extends GridDataViewModel` for standard grid / tree grids and grouped row grids
- #TODO link .d.ts class 
- data format
    - column major row data [#TODO example]
    - columns and column groups via facet data
- only contains contiguous blocks of rows (hence pages)





#TODO[WRITE_ABOUT]
- What is the difference between PivotDataViewModel and FlattenedDataViewModel
- pagination / caching etc via FlattenedDataViewModel
- metadata
