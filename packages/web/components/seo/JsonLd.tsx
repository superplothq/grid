import type { FaqItem } from '@/lib/home-content';
import { contactEmail, gridBasePath, githubUrl, siteName, siteUrl } from '@/lib/site-config';

export interface Breadcrumb {
  name: string;
  path: string;
}

export interface Person {
  name: string;
  jobTitle: string;
  image: string;
  path: string;
  sameAs: string[];
}

export interface Article {
  headline: string;
  description: string;
  path: string;
  image: string;
  author: Person;
  reviewer?: Person;
  datePublished: string;
  dateModified: string;
}

function personDocument(person: Person) {
  return {
    '@type': 'Person',
    name: person.name,
    jobTitle: person.jobTitle,
    image: `${siteUrl}${person.image}`,
    url: `${siteUrl}${person.path}`,
    sameAs: person.sameAs,
    worksFor: { '@type': 'Organization', name: siteName, url: siteUrl },
  };
}

export function JsonLd({
  faqItems,
  breadcrumbs,
  article,
  profile,
}: {
  faqItems?: Omit<FaqItem, 'hashPath' | 'answerNode'>[];
  breadcrumbs?: Breadcrumb[];
  article?: Article;
  profile?: Person;
}) {
  const documents: object[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: siteName,
      url: siteUrl,
      email: contactEmail,
      sameAs: [githubUrl],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: siteName,
      url: siteUrl,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: siteName,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Web',
      url: `${siteUrl}${gridBasePath}`,
      description:
        'A JavaScript grid library built for coding agents: composable primitives for tables, tree tables, and pivot tables over a fullstack SQL data pipeline.',
    },
  ];

  if (breadcrumbs && breadcrumbs.length > 0) {
    documents.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.name,
        item: `${siteUrl}${crumb.path}`,
      })),
    });
  }

  if (article) {
    documents.push({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: article.headline,
      description: article.description,
      image: `${siteUrl}${article.image}`,
      datePublished: article.datePublished,
      dateModified: article.dateModified,
      author: personDocument(article.author),
      publisher: { '@type': 'Organization', name: siteName, url: siteUrl },
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': `${siteUrl}${article.path}`,
        reviewedBy: article.reviewer && personDocument(article.reviewer),
      },
    });
  }

  if (profile) {
    documents.push({
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      url: `${siteUrl}${profile.path}`,
      mainEntity: personDocument(profile),
    });
  }

  if (faqItems && faqItems.length > 0) {
    documents.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqItems.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }

  return (
    <>
      {documents.map((document, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(document) }}
        />
      ))}
    </>
  );
}
