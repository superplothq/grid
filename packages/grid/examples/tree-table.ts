/**
 * Tree table
 *
 * An org chart drawn as a tree table, where every row is an employee and nests under their manager.
 *
 * In a tree table the hierarchy is part of the records: each employee is a real row with its own values, and its
 * parent is its manager. The nesting is not fixed by grouping fields, so branches reach different depths. Ada's
 * branch goes three levels down, while Kim's has a single report, and Ivy and Finn are leaves at shallower depths
 * than Dan and Eve.
 *
 * - The rows are listed depth first, so every manager sits directly above their reports, and each row's depth is
 *   packed into `rowMeta` with `createRowMeta`.
 * - The grid indents each row facet label by its depth, which draws the hierarchy without a custom renderer.
 * - Title and Start year are the employee's own values, not sums of their reports.
 */
import Grid, { FlattenedDataViewModel, createRowMeta } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

interface Employee {
  name: string;
  title: string;
  startYear: number;
  reports?: Employee[];
}

const org: Employee[] = [
  {
    name: "Ada", title: "CEO", startYear: 2012, reports: [
      { name: "Ben", title: "CTO", startYear: 2013, reports: [
        { name: "Cara", title: "Engineering Manager", startYear: 2016, reports: [
          { name: "Dan", title: "Software Engineer", startYear: 2020 },
          { name: "Eve", title: "Software Engineer", startYear: 2022 },
        ] },
        { name: "Finn", title: "Staff Engineer", startYear: 2015 },
      ] },
      { name: "Gia", title: "CFO", startYear: 2014, reports: [
        { name: "Hal", title: "Accountant", startYear: 2019 },
      ] },
      { name: "Ivy", title: "Executive Assistant", startYear: 2018 },
    ],
  },
  {
    name: "Kim", title: "Board Chair", startYear: 2012, reports: [
      { name: "Leo", title: "Board Secretary", startYear: 2017 },
    ],
  },
];

const rowFacet: string[] = [];
const rowMeta: number[] = [];
const titles: string[] = [];
const startYears: number[] = [];
function flatten(employees: Employee[], depth: number) {
  for (const employee of employees) {
    rowFacet.push(employee.name);
    rowMeta.push(createRowMeta(depth, !employee.reports, !!employee.reports));
    titles.push(employee.title);
    startYears.push(employee.startYear);
    if (employee.reports) flatten(employee.reports, depth + 1);
  }
}
flatten(org, 0);

const columnFacets: FacetData = [["Title", "Start year"]];

export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");
  grid.data = new FlattenedDataViewModel({
    data: [titles, startYears],
    columnFacets,
    rowFacet,
    rowMeta: new Uint8Array(rowMeta),
    options: {
      facetDefs: {
        row: [{ text: "Employee" }],
        col: [],
        axis: "col",
      },
    },
  });
  grid.draw();

  return () => mountPoint.remove();
}
