import path from 'node:path';
import { alternatives } from 'collections/server';
import { authors } from './authors';
import { gridAlternativesPath } from './site-config';

export type AlternativePage = (typeof alternatives)[number];

export function alternativeSlug(page: AlternativePage) {
  return path.basename(page.info.path, '.mdx');
}

export function alternativePath(page: AlternativePage) {
  return `${gridAlternativesPath}/${alternativeSlug(page)}/`;
}

export function getAlternative(slug: string) {
  return alternatives.find((page) => alternativeSlug(page) === slug);
}

export function alternativeAuthor(page: AlternativePage) {
  return authors[page.author];
}

export function alternativeReviewer(page: AlternativePage) {
  return page.reviewer === undefined ? undefined : authors[page.reviewer];
}

export function alternativeReadMinutes(page: AlternativePage) {
  const text = [
    ...page.structuredData.headings.map((heading) => heading.content),
    ...page.structuredData.contents.map((block) => block.content),
    ...page.faq.flatMap((item) => [item.question, item.answer]),
  ].join(' ');
  return Math.max(1, Math.round(text.split(/\s+/).length / 230));
}

export function sortedAlternatives(list: AlternativePage[] = alternatives) {
  return [...list].sort((a, b) => b.updated.localeCompare(a.updated));
}

export function authorAlternatives(slug: string) {
  return sortedAlternatives(alternatives.filter((page) => page.author === slug));
}

export function formatDate(date: string) {
  return new Date(date).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export { alternatives };
