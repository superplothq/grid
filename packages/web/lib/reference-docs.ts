import path from "node:path";
import { docsPath } from "./site-config";
import { referenceDocPages as scanReferenceDocPages } from "./reference-doc-pages.mjs";

/** Reference file basename (`viewmodel.md`) to the URL of the docs page that includes it. */
export function referenceDocPages(contentDir = path.resolve(process.cwd(), "content/docs")): Map<string, string> {
  return scanReferenceDocPages(contentDir, docsPath);
}
