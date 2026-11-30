'use client';

import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { gridDocsPath } from '@/lib/site-config';

const cta = {
  title: 'Build your grid with SuperPlot',
  description:
    'Use SuperPlot with your coding agent to build any grid you want, from simple tables to pivots and tree views.',
  button: 'Get started',
  href: `${gridDocsPath}/installation/`,
};

export function AlternativeRail({ items }: { items: { url: string; title: ReactNode }[] }) {
  const railRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLInputElement>(null);
  const tocRef = useRef<HTMLElement>(null);
  const linkRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const headings = items.map((item) => document.getElementById(decodeURIComponent(item.url.slice(1)))!);
    let pending = false;

    function update() {
      pending = false;
      const line = parseFloat(getComputedStyle(headings[0]).scrollMarginTop) + 2;
      let index = 0;
      headings.forEach((heading, i) => {
        if (heading.getBoundingClientRect().top <= line) {
          index = i;
        }
      });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        index = headings.length - 1;
      }
      setActiveIndex(index);
    }

    function schedule() {
      if (!pending) {
        pending = true;
        window.requestAnimationFrame(update);
      }
    }

    function closeOnOutsideClick(event: MouseEvent) {
      if (toggleRef.current!.checked && !railRef.current!.contains(event.target as Node)) {
        toggleRef.current!.checked = false;
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        toggleRef.current!.checked = false;
      }
    }

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    document.addEventListener('click', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    update();
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('click', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [items]);

  useEffect(() => {
    const toc = tocRef.current!;
    const link = linkRefs.current[activeIndex]!;
    if (
      link.offsetTop < toc.scrollTop ||
      link.offsetTop + link.offsetHeight > toc.scrollTop + toc.clientHeight
    ) {
      toc.scrollTop = link.offsetTop - toc.clientHeight / 2;
    }
  }, [activeIndex]);

  return (
    <aside ref={railRef} className="blog-rail" aria-label="On this page">
      <input
        ref={toggleRef}
        type="checkbox"
        id="blog-rail-toggle"
        className="blog-rail-checkbox"
        aria-label="Toggle contents"
      />
      <div className="blog-rail-bar">
        <label htmlFor="blog-rail-toggle" className="blog-rail-bar-toc" aria-hidden="true">
          Contents
        </label>
        <Link className="button button-primary" href={cta.href} data-track="alternatives_get_started">
          {cta.button}
        </Link>
      </div>
      <div className="blog-rail-panel">
        <nav ref={tocRef} className="blog-toc" aria-label="Contents">
          <p className="blog-toc-title">Contents</p>
          <ul>
            {items.map((item, index) => (
              <li key={item.url}>
                <a
                  ref={(link) => {
                    linkRefs.current[index] = link;
                  }}
                  href={item.url}
                  aria-current={index === activeIndex ? 'location' : undefined}
                  onClick={() => {
                    toggleRef.current!.checked = false;
                  }}
                >
                  {item.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="blog-cta">
          <p className="blog-cta-title">{cta.title}</p>
          <p className="blog-cta-description">{cta.description}</p>
          <Link className="button button-primary" href={cta.href} data-track="alternatives_get_started">
            {cta.button}
          </Link>
        </div>
      </div>
    </aside>
  );
}
