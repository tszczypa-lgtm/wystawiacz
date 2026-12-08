export const SESSION_PART_LIMIT = 100;
export function continuationName(name: string) {
  const match = /^(.*?) - czesc (\d+)$/.exec(name.trim());
  const base = match ? match[1] : name.trim();
  const suffix = ` - czesc ${match ? Number(match[2]) + 1 : 2}`;
  return base.slice(0, 120 - suffix.length) + suffix;
}
