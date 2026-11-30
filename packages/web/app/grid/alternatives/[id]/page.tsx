import type { Metadata } from 'next';
import type { ComponentProps, ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { AlternativeRail } from '@/components/alternatives/AlternativeRail';
import { AuthorBox } from '@/components/alternatives/AuthorBox';
import { AuthorByline } from '@/components/alternatives/AuthorByline';
import { Summary } from '@/components/alternatives/Summary';
import { JsonLd } from '@/components/seo/JsonLd';
import { Breadcrumbs } from '@/components/site/Breadcrumbs';
import {
  alternativeAuthor,
  alternativePath,
  alternativeReadMinutes,
  alternativeReviewer,
  alternatives,
  alternativeSlug,
  getAlternative,
} from '@/lib/alternatives-source';
import { authorPath, authorPerson } from '@/lib/authors';
import { gridAlternativesPath, gridBasePath, siteName, siteUrl } from '@/lib/site-config';

function AlternativeTable(props: ComponentProps<'table'>) {
  return (
    <div className="blog-table-wrap">
      <table {...props} />
    </div>
  );
}

function AlternativeLink(props: ComponentProps<'a'>) {
  const external = /^https?:\/\//.test(props.href ?? '');
  return <a {...props} rel={external ? 'nofollow' : props.rel} />;
}

export function generateStaticParams() {
  return alternatives.map((page) => ({ id: alternativeSlug(page) }));
}

export async function generateMetadata(props: PageProps<'/grid/alternatives/[id]'>): Promise<Metadata> {
  const { id } = await props.params;
  const page = getAlternative(id);
  if (!page) notFound();

  const url = `${siteUrl}${alternativePath(page)}`;
  const image = { url: page.image, width: 1200, height: 630, alt: page.title };
  const metaTitle = page.metaTitle ?? page.title;
  const author = alternativeAuthor(page);
  const authorUrl = `${siteUrl}${authorPath(author)}`;

  return {
    title: { absolute: metaTitle },
    description: page.description,
    authors: [{ name: author.name, url: authorUrl }],
    alternates: { canonical: url },
    openGraph: {
      type: 'article',
      siteName,
      url,
      title: metaTitle,
      description: page.description,
      publishedTime: page.published,
      modifiedTime: page.updated,
      authors: [authorUrl],
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title: metaTitle,
      description: page.description,
      images: [image],
    },
  };
}

export default async function AlternativePage(props: PageProps<'/grid/alternatives/[id]'>) {
  const { id } = await props.params;
  const page = getAlternative(id);
  if (!page) notFound();

  const MDX = page.body;
  const tocItems = page.toc.filter((item) => item.depth === 2);
  if (page.faq.length > 0) {
    tocItems.push({ url: '#frequently-asked-questions', title: 'FAQ', depth: 2 });
  }
  const author = alternativeAuthor(page);
  const reviewer = alternativeReviewer(page);

  return (
    <main className="blog-main">
      <JsonLd
        breadcrumbs={[
          { name: 'Grid', path: gridBasePath },
          { name: 'Alternatives', path: `${gridAlternativesPath}/` },
          { name: page.title, path: alternativePath(page) },
        ]}
        article={{
          headline: page.title,
          description: page.description,
          path: alternativePath(page),
          image: page.image,
          author: authorPerson(author),
          reviewer: reviewer && authorPerson(reviewer),
          datePublished: page.published,
          dateModified: page.updated,
        }}
        faqItems={page.faq}
      />
      <article className="blog-layout">
        <header className="route-hero blog-hero">
          <Breadcrumbs
            items={[
              { name: 'Grid', href: `${gridBasePath}/` },
              { name: 'Alternatives', href: `${gridAlternativesPath}/` },
              { name: page.title },
            ]}
          />
          <h1>{page.title}</h1>
          <AuthorByline
            author={author}
            reviewer={reviewer}
            updated={page.updated}
            readMinutes={alternativeReadMinutes(page)}
          />
          <p className="route-hero-lead">{page.lead}</p>
        </header>
        <AlternativeRail items={tocItems} />
        <div className="blog-body">
          <MDX
            components={{
              a: AlternativeLink,
              table: AlternativeTable,
              Summary: (props: { children: ReactNode }) => (
                <Summary url={`${siteUrl}${alternativePath(page)}`} {...props} />
              ),
            }}
          />
          {page.faq.length > 0 && (
            <section aria-labelledby="frequently-asked-questions">
              <h2 id="frequently-asked-questions">Frequently asked questions</h2>
              {page.faq.map((item) => (
                <div key={item.question}>
                  <h3>{item.question}</h3>
                  <p>{item.answer}</p>
                </div>
              ))}
            </section>
          )}
          <AuthorBox author={author} />
        </div>
      </article>
    </main>
  );
}
