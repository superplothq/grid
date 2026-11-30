import Link from 'next/link';
import { type Author, authorPath } from '@/lib/authors';
import { siteName } from '@/lib/site-config';

export function AuthorBox({ author }: { author: Author }) {
  const firstName = author.name.split(' ')[0];
  return (
    <section className="author-box" aria-label="About the author">
      <p className="author-box-label">About the author</p>
      <div className="author-box-row">
        <img className="author-photo" src={author.photo} alt={author.name} width={60} height={60} />
        <div>
          <p className="author-box-name">
            <Link href={authorPath(author)}>{author.name}</Link>
          </p>
          <p className="author-box-role">
            {author.role}, {siteName}
          </p>
          <p className="author-box-bio">{author.shortBio}</p>
          <p className="author-links">
            <Link href={authorPath(author)}>More articles by {firstName} →</Link>
            {author.links.map((link) => (
              <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
                {link.label}
              </a>
            ))}
          </p>
        </div>
      </div>
    </section>
  );
}
