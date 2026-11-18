import { visit } from "unist-util-visit";
import { gridSamplesPath } from "./site-config";
import { toWebDocsHref } from "./web-docs-href";

function svgChild(tagName: string, properties: Record<string, string>) {
  return { type: "element", tagName, properties, children: [] };
}

function exampleIcon() {
  return {
    type: "element",
    tagName: "svg",
    properties: {
      className: ["example-link-icon"],
      viewBox: "0 0 16 16",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1",
      ariaHidden: "true",
    },
    children: [
      svgChild("path", {
        d: "M3.5 1.5h9a2 2 0 0 1 2 2V6H6v8.5H3.5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z",
        fill: "currentColor",
        fillOpacity: "0.35",
        stroke: "none",
      }),
      svgChild("rect", { x: "1.5", y: "1.5", width: "13", height: "13", rx: "2" }),
      svgChild("path", { d: "M1.5 6h13M1.5 10.25h13M6 1.5v13M10.25 6v8.5" }),
    ],
  };
}

export function rehypeGridDocsLinks() {
  return (tree: any) => {
    visit(tree, "element", (node: any) => {
      if (node.tagName !== "a") return;
      const href = node.properties?.href;
      if (typeof href !== "string") return;
      node.properties.href = toWebDocsHref(href);
      if (node.properties.href.startsWith(`${gridSamplesPath}/`)) node.children.unshift(exampleIcon());
    });
  };
}
