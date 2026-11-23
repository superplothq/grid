import fs from "node:fs";
import path from "node:path";

// The reference docs in packages/grid/docs/reference are plain markdown that agents read from
// node_modules, so their links are relative to that folder (`./grid-events.md#hover`). On web each
// file is served by the docs page that includes it, so the same link has to become that page's URL.
// This map is derived from the <include> tags in content/docs rather than maintained by hand: moving
// an include to another page moves the links with it.
//
// Plain JS so that both the Next build (through lib/reference-docs.ts) and the TypeDoc plugin in
// typedoc/ can use it.
const INCLUDE_RE = /<include[^>]*>[^<]*?docs\/reference\/([^/#<\s]+\.md)(?:#[^<\s]*)?\s*<\/include>/g;

const cache = new Map();

/**
 * Reference file basename (`viewmodel.md`) to the URL of the docs page that includes it.
 * @param {string} contentDir - The docs content folder to scan for <include> tags.
 * @param {string} docsPath - The URL the docs are served under, such as `/grid/docs`.
 * @returns {Map<string, string>}
 */
export function referenceDocPages(contentDir, docsPath) {
  const cached = cache.get(contentDir);
  if (cached) return cached;
  const pages = new Map();
  for (const file of mdxFiles(contentDir)) {
    const url = pageUrl(contentDir, file, docsPath);
    for (const match of fs.readFileSync(file, "utf-8").matchAll(INCLUDE_RE)) {
      const name = match[1];
      const existing = pages.get(name);
      if (existing !== undefined && existing !== url) {
        // TODO[not implemented] a reference file included on more than one page. What ideally
        // happens: a whole-file include is the canonical page for the file and registers the bare
        // name; a section include (`file.md#heading`) registers only `file.md#heading` to its page,
        // so links to that heading resolve there while every other link resolves to the canonical
        // page; and only two whole-file includes of the same file are an error. Until that is built,
        // any second page including the same file is rejected.
        throw new Error(
          `${name} is included by both ${existing} and ${url}. A reference file can be included on one docs page only.`,
        );
      }
      pages.set(name, url);
    }
  }
  cache.set(contentDir, pages);
  return pages;
}

function mdxFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...mdxFiles(full));
    else if (entry.name.endsWith(".mdx")) out.push(full);
  }
  return out;
}

function pageUrl(contentDir, file, docsPath) {
  const rel = path.relative(contentDir, file).replace(/\.mdx$/, "").split(path.sep).join("/");
  const slug = rel.replace(/(^|\/)index$/, "");
  return slug ? `${docsPath}/${slug}` : docsPath;
}
