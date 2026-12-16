import type { Citation } from './types';

// Citations come from the database as JSON, so we check what we got before showing it
export function citationTitles(citations: unknown): string[] {
  if (!Array.isArray(citations)) return [];
  const titles = citations
    .map((citation) =>
      citation && typeof citation === 'object' && typeof (citation as Citation).title === 'string'
        ? (citation as Citation).title
        : null
    )
    .filter((title): title is string => Boolean(title));
  return [...new Set(titles)];
}