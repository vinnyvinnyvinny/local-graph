/** A name without the capitals, accents and spacing that people write differently. */
export const nameKey = (name: string): string =>
  // Only the accents of European scripts: in others, marks can change the word.
  name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/\s+/g, ' ').trim();

/** The different words of a name, as they are looked up. */
export const nameWords = (name: string): string[] => [...new Set(nameKey(name).match(/[\p{L}\p{N}\p{M}]+/gu) ?? [])];
