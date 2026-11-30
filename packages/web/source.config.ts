import { defineCollections, defineConfig, defineDocs } from 'fumadocs-mdx/config';
import { metaSchema, pageSchema } from 'fumadocs-core/source/schema';
import { z } from 'zod';
import { remarkDocGen } from 'fumadocs-docgen';
import { remarkAutoTypeTable } from 'fumadocs-typescript';
import { remarkMdxMermaid } from 'fumadocs-core/mdx-plugins';
import { fileRegionGenerator } from './lib/file-region-generator';
import { remarkClassOutline } from './lib/remark-class-outline';
import { remarkTypeTableWithDocs } from './lib/remark-type-table-with-docs';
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

export const alternatives = defineCollections({
  type: 'doc',
  dir: 'content/alternatives',
  files: ['*.mdx'],
  schema: pageSchema.extend({
    metaTitle: z.string().optional(),
    description: z.string(),
    lead: z.string(),
    author: z.string(),
    reviewer: z.string().optional(),
    published: z.string(),
    updated: z.string(),
    image: z.string(),
    faq: z.array(z.object({ question: z.string(), answer: z.string() })).default([]),
  }),
});

export default defineConfig({
  mdxOptions: {
    remarkPlugins: [
      [remarkUsagePattern, { patternsDir: path.resolve(process.cwd(), 'content/patterns') }],
      [remarkTypeTableWithDocs, { basePath: projectRoot }],
      [remarkAutoTypeTable, { options: { basePath: projectRoot } }],
      [remarkClassOutline, { basePath: projectRoot }],
      [remarkDocGen, { generators: [fileRegionGenerator({ basePath: projectRoot })] }],
      remarkMdxMermaid,
    ],
    rehypePlugins: [rehypeGridDocsLinks],
  },
});
