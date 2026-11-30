import type { MetadataRoute } from 'next';
import {
  alternativePath,
  alternatives,
  authorAlternatives,
  sortedAlternatives,
} from '@/lib/alternatives-source';
import { authorPath, authors } from '@/lib/authors';
import { source } from '@/lib/docs-source';
import {
  aboutPath,
  contactPath,
  gridAlternativesPath,
  gridBasePath,
  ourApproachPath,
  siteUrl,
} from '@/lib/site-config';

export const dynamic = 'force-static';

function absolute(path: string) {
  return `${siteUrl}${path.endsWith('/') ? path : `${path}/`}`;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [gridBasePath, ourApproachPath, aboutPath, contactPath].map((path) => ({
    url: absolute(path),
  }));
  const docs = source.getPages().map((page) => ({ url: absolute(page.url) }));
  const alternativePages = alternatives.map((page) => ({
    url: absolute(alternativePath(page)),
    lastModified: page.updated,
  }));
  const latest = sortedAlternatives()[0];
  const alternativesIndex = { url: absolute(gridAlternativesPath), lastModified: latest.updated };
  const authorPages = Object.values(authors)
    .map((author) => ({ author, articles: authorAlternatives(author.slug) }))
    .filter(({ articles }) => articles.length > 0)
    .map(({ author, articles }) => ({ url: absolute(authorPath(author)), lastModified: articles[0].updated }));
  return [...pages, ...docs, alternativesIndex, ...alternativePages, ...authorPages];
}
