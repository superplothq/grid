import Link from 'next/link';
import { type Author, authorPath } from '@/lib/authors';
import { formatDate } from '@/lib/alternatives-source';
import { siteName } from '@/lib/site-config';

export function AuthorByline({
  author,
  reviewer,
  updated,
  readMinutes,
}: {
  author: Author;
  reviewer?: Author;
  updated: string;
  readMinutes: number;
}) {
  return (
    <div className="blog-byline">
      <img className="author-photo" src={author.photo} alt={author.name} width={44} height={44} />
      <div>
        <p className="blog-byline-name">
          <Link href={authorPath(author)}>{author.name}</Link>
          <span>
            {' '}
            · {author.role}, {siteName}
          </span>
        </p>
        <p className="blog-byline-meta">
          {reviewer && (
            <>
              Reviewed by {reviewer.name}, {reviewer.role} ·{' '}
            </>
          )}
          Updated <time dateTime={updated}>{formatDate(updated)}</time> · {readMinutes} min read
        </p>
      </div>
    </div>
  );
}
