export function formatMoney(value: number): string {
  if (value >= 1_000_000) return `€${(value / 1_000_000).toFixed(1)}m`;
  if (value >= 1_000) return `€${Math.round(value / 1_000)}k`;
  return `€${value}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  return `${value.toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(y, m - 1, d));
}

export function formatRating(value: number): string {
  return value.toFixed(1);
}

export function getAge(birthDate: string, onDate: string): number {
  if (
    birthDate.length >= 10
    && onDate.length >= 10
    && birthDate.charCodeAt(4) === 45
    && birthDate.charCodeAt(7) === 45
    && onDate.charCodeAt(4) === 45
    && onDate.charCodeAt(7) === 45
  ) {
    const by = (birthDate.charCodeAt(0) - 48) * 1000
      + (birthDate.charCodeAt(1) - 48) * 100
      + (birthDate.charCodeAt(2) - 48) * 10
      + (birthDate.charCodeAt(3) - 48);
    const bm = (birthDate.charCodeAt(5) - 48) * 10 + (birthDate.charCodeAt(6) - 48);
    const bd = (birthDate.charCodeAt(8) - 48) * 10 + (birthDate.charCodeAt(9) - 48);
    const oy = (onDate.charCodeAt(0) - 48) * 1000
      + (onDate.charCodeAt(1) - 48) * 100
      + (onDate.charCodeAt(2) - 48) * 10
      + (onDate.charCodeAt(3) - 48);
    const om = (onDate.charCodeAt(5) - 48) * 10 + (onDate.charCodeAt(6) - 48);
    const od = (onDate.charCodeAt(8) - 48) * 10 + (onDate.charCodeAt(9) - 48);
    let age = oy - by;
    if (om < bm || (om === bm && od < bd)) age -= 1;
    return age;
  }
  const by = Number(birthDate.slice(0, 4));
  const bm = Number(birthDate.slice(5, 7));
  const bd = Number(birthDate.slice(8, 10));
  const oy = Number(onDate.slice(0, 4));
  const om = Number(onDate.slice(5, 7));
  const od = Number(onDate.slice(8, 10));
  let age = oy - by;
  if (om < bm || (om === bm && od < bd)) age -= 1;
  return age;
}

export function seasonIdFor(year: number): string {
  return `season:${year}-${String(year + 1).slice(-2)}`;
}

export function formatSeasonLabel(year: number): string {
  return `${year}/${String(year + 1).slice(-2)}`;
}

export function getInitials(name: string): string {
  const words = name.split(/[\s-]+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
}

export function makeId(prefix: string, ...parts: string[]): string {
  const slug = parts
    .map((part) =>
      part
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    )
    .filter(Boolean)
    .join('-');
  return `${prefix}:${slug}`;
}

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}
