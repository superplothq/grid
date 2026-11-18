import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/layouts/docs/page';
import { Markdown } from 'fumadocs-core/content/md';
import { ExampleHost } from '@/components/samples/example-host';
import { examples } from '@/lib/generated/examples';
import { rehypeGridDocsLinks } from '@/lib/rehype-grid-docs-links';

export function generateStaticParams() {
  return examples.map((example) => ({ id: example.id }));
}

export async function generateMetadata(props: PageProps<'/grid/samples/[id]'>): Promise<Metadata> {
  const { id } = await props.params;
  const example = examples.find((entry) => entry.id === id);
  if (!example) notFound();
  return { title: example.title, description: example.description };
}

export default async function SamplePage(props: PageProps<'/grid/samples/[id]'>) {
  const { id } = await props.params;
  const example = examples.find((entry) => entry.id === id);
  if (!example) notFound();

  const see = example.see.length > 0 ? `**See also**\n\n${example.see.map((link) => `- ${link}`).join('\n')}` : '';

  return (
    <DocsPage>
      <DocsTitle>{example.title}</DocsTitle>
      <DocsDescription>{example.description}</DocsDescription>
      <DocsBody>
        <Markdown rehypePlugins={[rehypeGridDocsLinks]}>{[example.body, see].join('\n\n')}</Markdown>
        <ExampleHost id={example.id} />
      </DocsBody>
    </DocsPage>
  );
}
