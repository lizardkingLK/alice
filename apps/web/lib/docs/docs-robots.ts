import type { Metadata } from 'next';

/** Shared noindex robots for in-app Help and Docs routes. */
export const DOCS_CONTENT_ROBOTS: NonNullable<Metadata['robots']> = {
  index: false,
  follow: false,
};
