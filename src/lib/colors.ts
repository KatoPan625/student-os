import type { CSSProperties } from 'react';

// Subject colors; each keeps white text at WCAG AA (>= 4.5:1).
export const SUBJECT_COLORS = [
  '#0f766e', // Teal
  '#1d4ed8', // Blue
  '#6d28d9', // Violet
  '#be185d', // Pink
  '#b91c1c', // Red
  '#b45309', // Amber
  '#15803d', // Green
  '#475569', // Slate
];

/** Black or white, whichever reads on the color: students may pick any hex, and one of the two is always >= 4.5:1. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map(at => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff';
}

export const subjectVars = (color = '#5c5c58') => ({ '--c': color, '--on-c': inkOn(color) }) as CSSProperties;
