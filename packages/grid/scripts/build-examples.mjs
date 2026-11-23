import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unified } from "unified";
import remarkParse from "remark-parse";
import { toString } from "mdast-util-to-string";
import { visit } from "unist-util-visit";
import GithubSlugger from "github-slugger";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const examplesDir = path.join(packageRoot, "examples");
const outDir = path.join(examplesDir, "dist");
const referenceDir = path.join(packageRoot, "docs/reference");
const exampleLinkRe = /(?:^|\/)examples\/(?:dist\/)?([^/#]+)\.ts$/;
const skipped = new Set(["dist", "tsconfig.json", "README.md"]);

function collectReferences(exampleIds) {
  const references = new Map(exampleIds.map((id) => [id, []]));
  const files = fs.readdirSync(referenceDir).filter((file) => file.endsWith(".md")).sort();
  for (const file of files) {
    const tree = unified().use(remarkParse).parse(fs.readFileSync(path.join(referenceDir, file), "utf8"));
    const slugger = new GithubSlugger();
    let heading;
    visit(tree, (node) => {
      if (node.type === "heading") {
        const text = toString(node);
        heading = { text, slug: slugger.slug(text) };
        return;
      }
      if (node.type !== "link") return;
      const match = exampleLinkRe.exec(node.url);
      if (!match) return;
      if (!references.has(match[1])) throw new Error(`${file} links to ${node.url}, but examples/${match[1]}.ts does not exist.`);
      const target = `../../docs/reference/${file}${heading ? `#${heading.slug}` : ""}`;
      references.get(match[1]).push({ label: heading ? heading.text : file, target });
    });
  }
  return references;
}

function withSeeAlso(source, references) {
  const match = /^\s*\/\*\*[\s\S]*?\*\//.exec(source);
  const block = match[0].replace(/\]\((?!https?:|#|\/)([^)]+)\)/g, "](../$1)");
  const existing = new Set([...block.matchAll(/@see\s+\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]));
  const added = [];
  for (const ref of references) {
    if (existing.has(ref.target)) continue;
    existing.add(ref.target);
    added.push(ref);
  }

  const lines = block.split("\n");
  const closing = lines.pop();
  const lastContent = lines[lines.length - 1].replace(/^\s*\*\s?/, "");
  if (added.length > 0 && !lastContent.startsWith("@")) lines.push(" *");
  for (const ref of added) lines.push(` * @see [${ref.label}](${ref.target})`);
  lines.push(closing);
  return lines.join("\n") + source.slice(match[0].length);
}

function writeIfChanged(dest, content) {
  if (fs.existsSync(dest) && fs.readFileSync(dest, "utf8") === content) return;
  fs.writeFileSync(dest, content);
}

function copyDir(from, to, references, written) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (from === examplesDir && skipped.has(entry.name)) continue;
    const src = path.join(from, entry.name);
    const dest = path.join(to, entry.name);
    written.add(dest);
    if (entry.isDirectory()) {
      copyDir(src, dest, references, written);
    } else if (from === examplesDir && entry.name.endsWith(".ts")) {
      const id = entry.name.replace(/\.ts$/, "");
      writeIfChanged(dest, withSeeAlso(fs.readFileSync(src, "utf8"), references.get(id)));
    } else {
      writeIfChanged(dest, fs.readFileSync(src, "utf8"));
    }
  }
}

function removeStale(dir, written) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (!written.has(file)) fs.rmSync(file, { recursive: true });
    else if (entry.isDirectory()) removeStale(file, written);
  }
}

const exampleIds = fs
  .readdirSync(examplesDir, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
  .map((entry) => entry.name.replace(/\.ts$/, ""));

const references = collectReferences(exampleIds);
const written = new Set();
copyDir(examplesDir, outDir, references, written);
removeStale(outDir, written);
console.log(`built ${exampleIds.length} example(s) into examples/dist`);
