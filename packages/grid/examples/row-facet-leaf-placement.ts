/**
 * Row facet leaf placement
 *
 * Sales grouped by continent and country, with the products shown either as row labels or as data.
 *
 * The table shows continents, the countries in each continent, and the products sold in each country. Each
 * continent and country row shows the total revenue and cost of the products below it. All groups are open.
 *
 * At the start, the product names are in the label column, below their country. A button moves the product names
 * into a Product column. The products stay in the same rows at the same indent. Only the column that shows their
 * names changes. The same button moves them back.
 */
import Grid, { FlattenedDataViewModel, createRowMeta } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

// Each record is one product sale in one country. The grid gets no group rows from the source.
interface Sale {
  continent: string;
  country: string;
  product: string;
  revenue: number;
  cost: number;
}

const sales: Sale[] = [
  { continent: "Europe", country: "Germany", product: "Laptop", revenue: 1300, cost: 750 },
  { continent: "Europe", country: "Germany", product: "Phone", revenue: 2730, cost: 1815 },
  { continent: "Europe", country: "UK", product: "Laptop", revenue: 1450, cost: 880 },
  { continent: "Europe", country: "UK", product: "Phone", revenue: 1900, cost: 1140 },
  { continent: "North America", country: "USA", product: "Laptop", revenue: 3200, cost: 2000 },
  { continent: "North America", country: "USA", product: "Phone", revenue: 3820, cost: 2410 },
  { continent: "North America", country: "Canada", product: "Laptop", revenue: 1300, cost: 800 },
  { continent: "North America", country: "Canada", product: "Phone", revenue: 1500, cost: 950 },
];

const GROUP_FIELDS = ["continent", "country"] as const;

// A flattened viewmodel has one row facet for all levels. The depth in `rowMeta` gives the nesting, not extra facet
// levels. So the group rows and the product rows go into the same arrays, depth first, and each row gets a depth.
//
// The two placements must show the same rows at the same depths. Only the place of the product name is different.
// So one function builds both placements from the same walk, and only the product name goes to a different array.
function buildRows(productsAsData: boolean) {
  const rowFacet: (string | null)[] = [];
  const rowMeta: number[] = [];
  const products: (string | null)[] = [];
  const revenue: number[] = [];
  const cost: number[] = [];

  function walk(records: Sale[], depth: number) {
    // A product row has nothing below it, so it is a leaf. It stays a leaf in both placements. A null row facet
    // entry only tells the grid that the row has no label; it does not change the row's place in the tree.
    if (depth === GROUP_FIELDS.length) {
      for (const record of records) {
        rowFacet.push(productsAsData ? null : record.product);
        rowMeta.push(createRowMeta(depth, true, false));
        products.push(productsAsData ? record.product : null);
        revenue.push(record.revenue);
        cost.push(record.cost);
      }
      return;
    }
    // The source has no group rows. The grid draws only the rows it gets, so the totals of a group row must be
    // calculated here. The viewmodel does not calculate them.
    const groups = new Map<string, Sale[]>();
    for (const record of records) {
      const label = record[GROUP_FIELDS[depth]];
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label)!.push(record);
    }
    for (const [label, members] of groups) {
      rowFacet.push(label);
      rowMeta.push(createRowMeta(depth, false, true));
      products.push(null);
      revenue.push(members.reduce((sum, record) => sum + record.revenue, 0));
      cost.push(members.reduce((sum, record) => sum + record.cost, 0));
      walk(members, depth + 1);
    }
  }
  walk(sales, 0);

  // The viewmodel takes data column by column. The Product column exists only when the products are data, so the
  // column headers and the data columns change together.
  const columnFacets: FacetData = productsAsData ? [["Product", "Revenue", "Cost"]] : [["Revenue", "Cost"]];
  const data = productsAsData ? [products, revenue, cost] : [revenue, cost];
  return { data, columnFacets, rowFacet, rowMeta: new Uint8Array(rowMeta) };
}

// Hover and pressed feedback needs pseudo-classes. Inline styles cannot express them, so the styles
// come from a style element.
const BUTTON_STYLES = `
.example-button { font: inherit; color: inherit; background: color-mix(in srgb, currentColor 8%, transparent); border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; padding: 4px 10px; cursor: pointer; transition: background-color 120ms; }
.example-button:hover { background: color-mix(in srgb, currentColor 16%, transparent); }
.example-button:active { background: color-mix(in srgb, currentColor 24%, transparent); }
`;

// Steps:
// 1. Prepare a grouped grid with a button above it that switches where the product names live.
// 2. Build all rows in example code, depth first, with group totals. The viewmodel only stores rows; it does not sum them.
// 3. Keep the placement in a plain variable. Only the button reads and changes it, so the grid never needs it.
// 4. On each click, rebuild the rows for the new placement and update the viewmodel with them.
// 5. Send the options again on each update. The row facet header changes with the placement, and options are remembered.
// 6. Redraw the grid after each update.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  // The grid attaches a shadow root to the element it mounts on. So the grid gets its own child element, and the
  // toolbar stays outside the shadow root.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  const style = document.createElement("style");
  style.textContent = BUTTON_STYLES;
  const toolbar = document.createElement("div");
  toolbar.style.cssText = "display: flex; align-items: center; font-size: 13px;";
  const button = document.createElement("button");
  button.className = "example-button";
  toolbar.append(button);

  const mountPoint = document.createElement("div");
  mountPoint.style.cssText = "flex: 1; min-height: 0; border: 1px solid color-mix(in srgb, currentColor 15%, transparent);";
  el.append(style, toolbar, mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");

  // The row facet header names the fields that give the labels. The product names leave the labels in one
  // placement, so the header must change with the placement. The viewmodel keeps the last options it gets, so each
  // update must send the options again to replace the header.
  const optionsFor = (productsAsData: boolean) => ({
    facetDefs: {
      row: [{ text: productsAsData ? "Continent / Country" : "Continent / Country / Product" }],
      col: [],
      axis: "col" as const,
    },
  });

  const viewModel = new FlattenedDataViewModel({ ...buildRows(false), options: optionsFor(false) });

  // Only the button outside the grid reads and changes the placement. No grid part needs it, so it lives in mount.
  let productsAsData = false;

  function update() {
    viewModel.updateData({ ...buildRows(productsAsData), options: optionsFor(productsAsData) });
    button.textContent = productsAsData ? "Show products as row labels" : "Show products as data";
    grid.draw();
  }

  button.onclick = () => {
    productsAsData = !productsAsData;
    update();
  };

  grid.data = viewModel;
  update();

  return () => {
    style.remove();
    toolbar.remove();
    mountPoint.remove();
  };
}
