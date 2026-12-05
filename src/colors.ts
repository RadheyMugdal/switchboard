/** Account colors. `ansi` is the terminal-tab theme color that matches the swatch. */
export interface PaletteColor {
  key: string;
  name: string;
  hex: string;
  ansi: string;
}

export const PALETTE: PaletteColor[] = [
  { key: 'coral', name: 'Coral', hex: '#E5735A', ansi: 'terminal.ansiRed' },
  { key: 'green', name: 'Green', hex: '#3FB27F', ansi: 'terminal.ansiGreen' },
  { key: 'blue', name: 'Blue', hex: '#4C8DF6', ansi: 'terminal.ansiBlue' },
  { key: 'violet', name: 'Violet', hex: '#A66BE8', ansi: 'terminal.ansiMagenta' },
  { key: 'amber', name: 'Amber', hex: '#E0A93B', ansi: 'terminal.ansiYellow' },
  { key: 'teal', name: 'Teal', hex: '#2FB5C2', ansi: 'terminal.ansiCyan' },
];

export function colorFor(key: string | undefined, index: number): PaletteColor {
  return PALETTE.find(c => c.key === key) ?? PALETTE[index % PALETTE.length];
}

/** Pick the first palette color not already used. */
export function nextColor(used: (string | undefined)[]): string {
  return (PALETTE.find(c => !used.includes(c.key)) ?? PALETTE[used.length % PALETTE.length]).key;
}
