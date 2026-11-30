export interface AuthorLink {
  label: string;
  href: string;
}

export interface Author {
  slug: string;
  name: string;
  role: string;
  photo: string;
  shortBio: string;
  bio: string[];
  topics: string[];
  links: AuthorLink[];
}

const loremShort =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.';

const loremLong =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum. Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo.';

export const authors: Record<string, Author> = {
  'akash-goswami': {
    slug: 'akash-goswami',
    name: 'Akash Goswami',
    role: 'CTO',
    photo: '/authors/akash-goswami.webp',
    shortBio:
      'Akash is the CTO of SuperPlot, where he builds its agent-first data grid and pivot engine. He created Muze, a data visualization library that now powers leading BI systems. He has experience across disparate domains like RPA, mainframe, BI, data visualization and data engineering.',
    bio: [
      'Akash is the CTO of SuperPlot, where he leads the design of its agent-first JavaScript grid, pivot engine and data pipeline.',
      'He has experience across disparate domains like RPA, mainframe, BI, data visualization and data engineering. He created Muze, a data visualization library that now powers leading BI systems.',
      'He is drawn to how the components of a complex system interact, and to the grammar, the underlying mental model, that governs how the whole system behaves.',
      'Outside work, he plays music and is a heavy metal enthusiast \\m/',
    ],
    topics: ['Data grids', 'Pivot tables', 'Headless UI'],
    links: [
      { label: 'LinkedIn', href: 'https://www.linkedin.com/in/akash-goswami/' },
      { label: 'GitHub', href: 'https://github.com/adotg' },
      { label: 'X', href: 'https://x.com/akashdotg' },
    ],
  },
  'siddeshwar-patri': {
    slug: 'siddeshwar-patri',
    name: 'Siddeshwar Patri',
    role: 'CMO',
    photo: '/authors/siddeshwar-patri.webp',
    shortBio: loremShort,
    bio: [loremLong],
    topics: [],
    links: [{ label: 'LinkedIn', href: 'https://www.linkedin.com/in/siddeshwar-patri/' }],
  },
};

export const authorsPath = '/authors';

export function authorPath(author: Author) {
  return `${authorsPath}/${author.slug}/`;
}

export function authorPerson(author: Author) {
  return {
    name: author.name,
    jobTitle: author.role,
    image: author.photo,
    path: authorPath(author),
    sameAs: author.links.map((link) => link.href),
  };
}
