import { referenceDocPages } from "./reference-docs";
import { gridSamplesPath } from "./site-config";

// Docs pages ported from the standalone docs site (and the JSDoc embedded in grid
// source that the type-table/class-outline generators pull in) use root-absolute
// `/docs/...` links. Web serves docs under `/grid/docs/...`, and the type reference
// page moved out of the old `api-references/` folder to a top-level route, so remap
// that specifically and prefix everything else.
//
// Links to a reference markdown file (`./grid-events.md#hover` inside an included reference doc,
// `../../docs/reference/viewmodel.md#lifecycle` in a JSDoc `@see`) resolve to the docs page that
// includes that file, keeping the anchor. A file no page includes is left as is.
export function toWebDocsHref(href: string): string {
  const example = /(?:^|\/)examples\/(?:dist\/)?([^/]+)\.ts$/.exec(href);
  if (example) return `${gridSamplesPath}/${example[1]}`;
  const reference = /(?:^|\/)([^/]+\.md)(#.*)?$/.exec(href);
  if (reference) {
    const page = referenceDocPages().get(reference[1]);
    if (page) return page + (reference[2] ?? "");
  }
  if (href.startsWith("/docs/api-references/type-references")) {
    return "/grid/docs/type-references" + href.slice("/docs/api-references/type-references".length);
  }
  if (href.startsWith("/docs/")) return "/grid" + href;
  return href;
}
