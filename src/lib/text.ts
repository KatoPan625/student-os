/** Lowercase text without Vietnamese diacritics, so "toan" finds "Toán". Keeps the length of NFC text: a letter that would grow (Hangul) stays as typed. */
export function foldVietnamese(text: string): string {
  return text.normalize('NFC').replace(/[\p{L}\p{Uppercase}]/gu, letter => {
    const folded = letter.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace('đ', 'd');
    return folded.length === letter.length ? folded : letter;
  });
}
