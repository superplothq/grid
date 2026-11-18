'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { examples } from '@/lib/generated/examples';
import '@superplot/grid/grid.css';

type Theme = 'light' | 'dark';

function pageTheme(): Theme {
  const attr = document.documentElement.dataset.theme;
  if (attr === 'light' || attr === 'dark') return attr;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function subscribeToTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const media = matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener('change', onChange);
  };
}

export function ExampleHost({ id }: { id: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const theme = useSyncExternalStore<Theme | null>(subscribeToTheme, pageTheme, () => null);

  useEffect(() => {
    if (!theme) return;
    const host = hostRef.current!;
    let cleanup: (() => void) | undefined;
    let disposed = false;

    examples.find((example) => example.id === id)!.load().then((mod) => {
      if (disposed) return;
      cleanup = mod.mount(host, { theme });
    });

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [id, theme]);

  return (
    <div
      ref={hostRef}
      className="not-prose my-6"
      style={{
        position: 'relative',
        height: 320,
        overflow: 'hidden',
        borderRadius: 8,
        border: '1px solid color-mix(in srgb, currentColor 15%, transparent)',
      }}
    />
  );
}
