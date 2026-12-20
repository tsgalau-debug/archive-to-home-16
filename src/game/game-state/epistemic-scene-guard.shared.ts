export function normalizeEntityName(value?: string | null): string {
  return (value || '').replaceAll('_', ' ').toLowerCase().trim();
}

export function containsWordBoundaryToken(haystack: string, needle: string): boolean {
  const trimmed = (needle || '').trim();
  if (!haystack || trimmed.length < 2) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}($|[^\\p{L}\\p{N}_])`, 'iu').test(haystack);
}
