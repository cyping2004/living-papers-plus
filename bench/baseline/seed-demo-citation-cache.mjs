import { fileCache } from '../../upstream/node_modules/@uwdata/file-cache/src/file-cache.js';

const doi = '10.1145/3586183.3606791';
const fields = 'url,title,abstract,venue,year,referenceCount,citationCount,tldr';
const cacheDir = process.argv[2] || 'papers/demo/.cache';
const cache = await fileCache({ cacheDir, defaultTTL: 1000 * 60 * 60 * 24 * 365 });

await cache.set(`doi:${doi}`, {
  id: `doi:${doi}`,
  type: 'paper-conference',
  DOI: doi,
  title: 'Living Papers: A Language Toolkit for Augmented Scholarly Communication',
  author: [{ family: 'Heer', given: 'Jeffrey' }],
  issued: { 'date-parts': [[2023]] },
  'container-title': 'UIST',
  URL: `https://doi.org/${doi}`
});

await cache.set(
  `https://api.semanticscholar.org/graph/v1/paper/DOI:${doi}?fields=${encodeURIComponent(fields)}`,
  {
    paperId: 'offline-living-papers-uist-2023',
    doi,
    title: 'Living Papers: A Language Toolkit for Augmented Scholarly Communication',
    abstract: 'Offline baseline cache entry for reproducible compilation.',
    venue: 'UIST',
    year: 2023,
    url: `https://doi.org/${doi}`,
    referenceCount: 0,
    citationCount: 0
  }
);

console.log(`Seeded citation cache: ${cacheDir}`);
