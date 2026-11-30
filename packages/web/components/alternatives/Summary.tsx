import type { ReactNode } from 'react';

const assistants = [
  { id: 'claude', name: 'Claude', icon: '/icons/ai/claude.svg', href: 'https://claude.ai/new?q=' },
  { id: 'chatgpt', name: 'ChatGPT', icon: '/icons/ai/chatgpt.svg', href: 'https://chatgpt.com/?q=' },
  { id: 'perplexity', name: 'Perplexity', icon: '/icons/ai/perplexity.svg', href: 'https://www.perplexity.ai/?q=' },
  {
    id: 'google',
    name: 'Google AI',
    icon: '/icons/ai/gemini.svg',
    href: 'https://www.google.com/search?udm=50&aep=11&q=',
  },
  { id: 'grok', name: 'Grok', icon: '/icons/ai/grok.svg', href: 'https://grok.com/?q=' },
];

export function Summary({ url, children }: { url: string; children: ReactNode }) {
  const prompt = encodeURIComponent(
    `Summarize this article: ${url}\n\nCite the page for any figures, formulas or definitions you use.`,
  );
  return (
    <div className="blog-callout">
      <div className="blog-callout-body">{children}</div>
      <div className="ai-summarize">
        <span className="ai-summarize-label">Summarize with AI:</span>
        <ul>
          {assistants.map((assistant) => (
            <li key={assistant.id}>
              <a
                href={`${assistant.href}${prompt}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Summarize with ${assistant.name}`}
                title={assistant.name}
                data-track="summarize_with_ai"
                data-track-label={assistant.id}
              >
                <span
                  className="ai-summarize-icon"
                  style={{ maskImage: `url(${assistant.icon})`, WebkitMaskImage: `url(${assistant.icon})` }}
                />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
