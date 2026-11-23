import { apiReferenceHref, apiReferenceIndexHref } from "./api-reference";
import { referenceDocPages } from "./reference-docs";
import { gridSamplesPath } from "./site-config";

// Docs pages ported from the standalone docs site use root-absolute
// `/docs/...` links. Web serves docs under `/grid/docs/...`, so prefix them. Links to a
// symbol, either the old `/docs/api-references/type-references#symbol` or a declaration
// file with the symbol as anchor (`../../dist/renderer/types.d.ts#VTrackDef`), go to that
// symbol's page in the TypeDoc API reference.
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
  const declaration = /\.d\.ts#(\w+)$/.exec(href);
  if (declaration) return apiReferenceHref(declaration[1]);
  const typeReference = /^\/docs\/api-references\/type-references(?:#(\w+))?$/.exec(href);
  if (typeReference) return typeReference[1] ? apiReferenceHref(typeReference[1]) : apiReferenceIndexHref;
  if (href.startsWith("/docs/")) return "/grid" + href;
  return href;
}
