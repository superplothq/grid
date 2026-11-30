import type { Metadata } from 'next';
import { AlternativeCardGrid } from '@/components/alternatives/AlternativeCard';
import { JsonLd } from '@/components/seo/JsonLd';
import { Breadcrumbs } from '@/components/site/Breadcrumbs';
import { sortedAlternatives } from '@/lib/alternatives-source';
import { gridAlternativesPath, gridBasePath, siteUrl } from '@/lib/site-config';

const title = 'JavaScript Grid Alternatives';
const lead =
  'Practical comparisons of popular JavaScript data grids: what each library supplies, what your application still builds, licensing, and when switching is worth the work.';

export const metadata: Metadata = {
  title,
  description: lead,
  alternates: { canonical: `${siteUrl}${gridAlternativesPath}/` },
};

export default function AlternativesIndexPage() {
  return (
    <main className="blog-main">
      <JsonLd
        breadcrumbs={[
          { name: 'Grid', path: gridBasePath },
          { name: 'Alternatives', path: `${gridAlternativesPath}/` },
        ]}
      />
      <header className="route-hero">
        <Breadcrumbs items={[{ name: 'Grid', href: `${gridBasePath}/` }, { name: 'Alternatives' }]} />
        <h1>{title}</h1>
        <p className="route-hero-lead">{lead}</p>
      </header>
      <section className="alt-index">
        <AlternativeCardGrid pages={sortedAlternatives()} />
      </section>
    </main>
  );
}
