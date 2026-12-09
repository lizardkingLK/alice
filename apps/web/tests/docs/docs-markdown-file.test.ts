import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  readDocsMarkdownBySlug,
  slugStringToParts,
} from '@/lib/docs/docs-markdown-file';
import {
  memberUserGuideEnrichment,
  userGuideTestEntry,
} from '@/tests/docs/docs-test-helpers';

describe('docs-markdown-file', () => {
  it('parses slug strings into path parts', () => {
    expect(slugStringToParts('')).toBeNull();
    expect(slugStringToParts('   ')).toBeNull();
    expect(slugStringToParts('index')).toEqual([]);
    expect(slugStringToParts('user-guide/projects')).toEqual([
      'user-guide',
      'projects',
    ]);
  });

  it('reads markdown for a matching index entry', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'alice-docs-'));
    const relativePath = 'user-guide/README.md';
    mkdirSync(path.join(root, 'user-guide'), { recursive: true });
    writeFileSync(path.join(root, relativePath), '# Help\n\nBody.\n', 'utf8');

    const entry = userGuideTestEntry(
      relativePath,
      '# Help\n\nBody.\n',
      memberUserGuideEnrichment('Help', 0, 1)
    );

    const result = readDocsMarkdownBySlug([entry], root, ['user-guide']);
    expect(result?.entry.slug).toBe('user-guide');
    expect(result?.markdown).toContain('# Help');
  });

  it('returns null when the slug is missing from the index', () => {
    expect(readDocsMarkdownBySlug([], '/tmp', ['missing'])).toBeNull();
  });
});
