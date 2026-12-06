import names from './seed/real-football-names.json';

function nameKey(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd').replace(/ł/g, 'l').replace(/ø/g, 'o')
    .replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

const realNames = new Set(names.map(nameKey));

export function isRealFootballName(name: string): boolean {
  return realNames.has(nameKey(name));
}
