/**
 * Tree table
 *
 * An org chart shown as a tree table, where each employee is a row below their manager.
 *
 * Each row is one employee and shows the employee's title and start year. The rows of an employee's reports come
 * directly below the employee's row, with a larger indent. The branches have different depths. Ada's branch goes
 * three levels down. Kim's branch has only one report. Ivy and Finn have no reports, at a smaller depth than Dan
 * and Eve.
 *
 * The title and start year of a manager are the manager's own values. They are not totals of the reports.
 */
import Grid, { FlattenedDataViewModel, createRowMeta } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

// Each employee has their reports in a nested list, so the tree is in the data itself.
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

// Each manager must show directly above their reports, at a smaller indent. A flattened viewmodel has one row facet
// for all levels, and the depth in `rowMeta` gives the nesting. So a depth first walk puts each manager before their
// reports, and each row gets its depth. The grid indents the row facet label by that depth, so no custom renderer
// is necessary.
//
// Each row shows the employee's own values. So the data columns take the values from the record, not from a sum.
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

// Steps:
// 1. Prepare a tree grid. The employee names are the row facet labels.
// 2. Build all rows in example code, depth first, so each manager comes directly above their reports.
// 3. Give each row its depth in rowMeta. The grid indents each label by its depth, so the tree needs no custom renderer.
// 4. Put the employee's own title and start year in the data columns. Do not sum the reports.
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
