/** Split a comma-separated input into trimmed non-empty tokens. */
export function splitCsv(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}
