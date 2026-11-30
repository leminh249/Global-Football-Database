const NON_ASCII_RE = /[\u0080-\uFFFF]/;
const DIACRITIC_RE = /\p{Diacritic}/gu;

export function normalizeText(value: string): string {
  if (!NON_ASCII_RE.test(value)) {
    return value.toLowerCase().trim();
  }
  return value
    .normalize('NFD')
    .replace(DIACRITIC_RE, '')
    .toLowerCase()
    .trim();
}
