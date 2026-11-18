import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import type * as PageTree from 'fumadocs-core/page-tree';
import { DocsProvider } from '@/components/docs/provider';
import { MobileSidebarFab } from '@/components/docs/mobile-sidebar-fab';
import { examples } from '@/lib/generated/examples';
import { gridSamplesPath } from '@/lib/site-config';
import '../docs/docs.css';

const tree: PageTree.Root = {
  name: 'Samples',
  children: [
    { type: 'page', name: 'All samples', url: gridSamplesPath },
    { type: 'separator', name: 'Samples' },
    ...examples.map((example): PageTree.Item => ({
      type: 'page',
      name: example.title,
      url: `${gridSamplesPath}/${example.id}`,
    })),
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <DocsProvider>
      <DocsLayout
        tree={tree}
        nav={{ enabled: false }}
        themeSwitch={{ enabled: false }}
        sidebar={{ collapsible: true }}
      >
        {children}
        <MobileSidebarFab />
      </DocsLayout>
    </DocsProvider>
  );
}
