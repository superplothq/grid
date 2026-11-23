import fs from "node:fs";
import path from "node:path";
import { gridBasePath } from "./site-config";

export const apiReferencePath = `${gridBasePath}/api`;
export const apiReferenceIndexHref = `${apiReferencePath}/index.html`;

const KIND_DIRS = ["classes", "interfaces", "types", "functions", "variables", "enums"];

let pages: Map<string, string> | undefined;
const unresolved = new Set<string>();

function apiPages(): Map<string, string> {
  if (pages) return pages;
  pages = new Map();
  const outDir = path.resolve(process.cwd(), "public", apiReferencePath.slice(1));
  for (const kind of KIND_DIRS) {
    const dir = path.join(outDir, kind);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      const symbol = file.replace(/^[^.]+\./, "").replace(/\.html$/, "").toLowerCase();
      if (!pages.has(symbol)) pages.set(symbol, `${apiReferencePath}/${kind}/${file}`);
    }
  }
  return pages;
}

export function apiReferenceHref(symbol: string): string {
  const page = apiPages().get(symbol.toLowerCase());
  if (page) return page;
  if (!unresolved.has(symbol)) {
    unresolved.add(symbol);
    console.warn(`[api-reference] no API reference page for "${symbol}", linking to the index instead. Export it from @superplot/grid to give it a page.`);
  }
  return apiReferenceIndexHref;
}
