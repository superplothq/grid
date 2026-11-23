import path from "node:path";
import { fileURLToPath } from "node:url";
import { Converter } from "typedoc";
import { referenceDocPages } from "../lib/reference-doc-pages.mjs";

// JSDoc links to the grid reference docs are relative (`../../docs/reference/viewmodel.md#data-layout`) so
// that they open the real file from node_modules. TypeDoc would copy such a file into `media/` and link the
// copy. This points the link at the docs page that includes the file instead, the same page the docs site
// links to. TypeDoc only copies a file when it renders a link to it, so a file linked this way is not copied.
// A file no docs page includes keeps its `media/` link.
const contentDir = fileURLToPath(new URL("../content/docs", import.meta.url));
const docsPath = "/grid/docs";

export function load(app) {
  app.converter.on(Converter.EVENT_RESOLVE_END, (context) => {
    const { project } = context;
    const pages = referenceDocPages(contentDir, docsPath);

    const rewrite = (parts) => {
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (part.kind !== "relative-link" || typeof part.target !== "number") continue;
        const page = pages.get(path.basename(project.files.resolvePath(part.target)));
        if (!page) continue;
        parts[i] = { kind: "text", text: part.targetAnchor ? `${page}#${part.targetAnchor}` : page };
      }
    };

    for (const reflection of Object.values(project.reflections)) {
      if (!reflection.comment) continue;
      rewrite(reflection.comment.summary);
      for (const tag of reflection.comment.blockTags) rewrite(tag.content);
    }
  });
}
