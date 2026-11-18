import type { Metadata } from 'next';
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/layouts/docs/page';
import { Card, Cards } from 'fumadocs-ui/components/card';
import { JsonLd } from '@/components/seo/JsonLd';
import { examples } from '@/lib/generated/examples';
import { gridBasePath, gridSamplesPath, siteUrl } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Samples',
  description: 'Runnable SuperPlot grid samples, each showing one grid capability.',
  alternates: { canonical: `${siteUrl}${gridSamplesPath}` },
};

export default function SamplesPage() {
  return (
    <DocsPage>
      <JsonLd
        breadcrumbs={[
          { name: 'Grid', path: gridBasePath },
          { name: 'Samples', path: gridSamplesPath },
        ]}
      />
      <DocsTitle>Samples</DocsTitle>
      <DocsDescription>Runnable samples, each showing one grid capability.</DocsDescription>
      <DocsBody>
        <Cards>
          {examples.map((example) => (
            <Card
              key={example.id}
              title={example.title}
              description={example.description}
              href={`${gridSamplesPath}/${example.id}`}
            />
          ))}
        </Cards>
      </DocsBody>
    </DocsPage>
  );
}
