import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AlternativeCardGrid } from '@/components/alternatives/AlternativeCard';
import { JsonLd } from '@/components/seo/JsonLd';
import { Breadcrumbs } from '@/components/site/Breadcrumbs';
import { authorAlternatives } from '@/lib/alternatives-source';
import { authorPath, authorPerson, authors } from '@/lib/authors';
import { gridBasePath, siteName, siteUrl } from '@/lib/site-config';

export function generateStaticParams() {
  return Object.keys(authors)
    .filter((slug) => authorAlternatives(slug).length > 0)
    .map((slug) => ({ slug }));
}

export async function generateMetadata(props: PageProps<'/authors/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const author = authors[slug];
  if (!author) notFound();

  const url = `${siteUrl}${authorPath(author)}`;
  return {
    title: `${author.name}, ${author.role}`,
    description: author.shortBio,
    alternates: { canonical: url },
    openGraph: {
      type: 'profile',
      siteName,
      url,
      title: `${author.name}, ${author.role} at ${siteName}`,
      description: author.shortBio,
      images: [{ url: author.photo, width: 887, height: 887, alt: author.name }],
    },
  };
}

export default async function AuthorPage(props: PageProps<'/authors/[slug]'>) {
  const { slug } = await props.params;
  const author = authors[slug];
  if (!author) notFound();

  const articles = authorAlternatives(slug);
  const firstName = author.name.split(' ')[0];

  return (
    <main className="blog-main">
      <JsonLd
        breadcrumbs={[
          { name: 'Grid', path: gridBasePath },
          { name: author.name, path: authorPath(author) },
        ]}
        profile={authorPerson(author)}
      />
      <header className="route-hero author-hero">
        <Breadcrumbs items={[{ name: 'Grid', href: `${gridBasePath}/` }, { name: author.name }]} />
        <div className="author-hero-row">
          <img className="author-photo" src={author.photo} alt={author.name} width={96} height={96} />
          <div>
            <h1>{author.name}</h1>
            <p className="author-hero-role">
              {author.role}, {siteName}
            </p>
            <div className="author-hero-bio">
              {author.bio.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
            {author.topics.length > 0 && (
              <ul className="author-topics">
                {author.topics.map((topic) => (
                  <li key={topic}>{topic}</li>
                ))}
              </ul>
            )}
            <p className="author-links">
              {author.links.map((link) => (
                <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
                  {link.label}
                </a>
              ))}
            </p>
          </div>
        </div>
      </header>
      <section className="alt-index" aria-labelledby="author-articles">
        <h2 id="author-articles" className="alt-index-heading">
          Articles by {firstName} ({articles.length})
        </h2>
        <AlternativeCardGrid pages={articles} />
      </section>
    </main>
  );
}
