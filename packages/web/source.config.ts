import { defineConfig, defineDocs } from 'fumadocs-mdx/config';
import { metaSchema, pageSchema } from 'fumadocs-core/source/schema';
import { z } from 'zod';
import { remarkDocGen } from 'fumadocs-docgen';
import { remarkMdxMermaid } from 'fumadocs-core/mdx-plugins';
import { fileRegionGenerator } from './lib/file-region-generator';
import { remarkUsagePattern } from './lib/remark-usage-pattern';
import { rehypeGridDocsLinks } from './lib/rehype-grid-docs-links';
import path from 'node:path';

const projectRoot = path.resolve(process.cwd(), '..', '..');

export const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    schema: pageSchema,
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
  meta: {
    schema: metaSchema,
  },
});

export const samples = defineDocs({
  dir: '../samples/src',
  docs: {
    schema: pageSchema.extend({
      thumbnail: z.string().optional(),
      datasets: z.array(z.string()).default([]),
      runtime: z.enum(['static', 'duckdb']).default('static'),
      tags: z.array(z.string()).default([]),
    }),
    files: ['**/*.mdx'],
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
  meta: {
    schema: metaSchema,
    files: ['**/meta.json'],
  },
});

export default defineConfig({
  mdxOptions: {
    remarkPlugins: [
      [remarkUsagePattern, { patternsDir: path.resolve(process.cwd(), 'content/patterns') }],
      [remarkDocGen, { generators: [fileRegionGenerator({ basePath: projectRoot })] }],
      remarkMdxMermaid,
    ],
    rehypePlugins: [rehypeGridDocsLinks],
  },
});
