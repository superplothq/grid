import Link from 'next/link';
import {
  type AlternativePage,
  alternativePath,
  alternativeReadMinutes,
  formatDate,
} from '@/lib/alternatives-source';

export function AlternativeCard({ page }: { page: AlternativePage }) {
  return (
    <Link className="alt-card" href={alternativePath(page)}>
      <img src={page.image} alt="" width={1200} height={630} loading="lazy" />
      <div className="alt-card-body">
        <p className="alt-card-title">{page.title}</p>
        <p className="alt-card-description">{page.description}</p>
        <p className="alt-card-meta">
          Updated <time dateTime={page.updated}>{formatDate(page.updated)}</time> ·{' '}
          {alternativeReadMinutes(page)} min read
        </p>
      </div>
    </Link>
  );
}

export function AlternativeCardGrid({ pages }: { pages: AlternativePage[] }) {
  return (
    <ul className="alt-card-grid">
      {pages.map((page) => (
        <li key={page.title}>
          <AlternativeCard page={page} />
        </li>
      ))}
    </ul>
  );
}
