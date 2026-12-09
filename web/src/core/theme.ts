// Terminal colour themes (theme.rs in the Rust core).
//
// A design names colours either as hex (`#ff5555`) or as one of the 16 ANSI
// names (`brightBlue`); names are resolved through the design's theme, as the
// editor's canvas does. `THEMES` lives here, free of React and zustand;
// `stores/themeStore.ts` re-exports it.

/** The 16 ANSI colour names a design may use instead of hex. */
export const ANSI_NAMES = [
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'brightBlack',
  'brightRed',
  'brightGreen',
  'brightYellow',
  'brightBlue',
  'brightMagenta',
  'brightCyan',
  'brightWhite',
] as const;

export type ThemeName =
  | 'default'
  | 'solarized-dark'
  | 'solarized-light'
  | 'dracula'
  | 'nord'
  | 'monokai'
  | 'gruvbox'
  | 'tokyo-night'
  | 'nightfox'
  | 'sonokai';

export type AnsiColors = Record<(typeof ANSI_NAMES)[number], string>;

/** Terminal color themes. */
export const THEMES: Record<ThemeName, AnsiColors> = {
  default: {
    black: '#000000',
    red: '#ff0000',
    green: '#00ff00',
    yellow: '#ffff00',
    blue: '#0000ff',
    magenta: '#ff00ff',
    cyan: '#00ffff',
    white: '#ffffff',
    brightBlack: '#808080',
    brightRed: '#ff8080',
    brightGreen: '#80ff80',
    brightYellow: '#ffff80',
    brightBlue: '#8080ff',
    brightMagenta: '#ff80ff',
    brightCyan: '#80ffff',
    brightWhite: '#ffffff',
  },
  'solarized-dark': {
    black: '#073642',
    red: '#dc322f',
    green: '#859900',
    yellow: '#b58900',
    blue: '#268bd2',
    magenta: '#d33682',
    cyan: '#2aa198',
    white: '#eee8d5',
    brightBlack: '#002b36',
    brightRed: '#cb4b16',
    brightGreen: '#586e75',
    brightYellow: '#657b83',
    brightBlue: '#839496',
    brightMagenta: '#6c71c4',
    brightCyan: '#93a1a1',
    brightWhite: '#fdf6e3',
  },
  'solarized-light': {
    black: '#eee8d5',
    red: '#dc322f',
    green: '#859900',
    yellow: '#b58900',
    blue: '#268bd2',
    magenta: '#d33682',
    cyan: '#2aa198',
    white: '#073642',
    brightBlack: '#fdf6e3',
    brightRed: '#cb4b16',
    brightGreen: '#93a1a1',
    brightYellow: '#839496',
    brightBlue: '#657b83',
    brightMagenta: '#6c71c4',
    brightCyan: '#586e75',
    brightWhite: '#002b36',
  },
  dracula: {
    black: '#21222c',
    red: '#ff5555',
    green: '#50fa7b',
    yellow: '#f1fa8c',
    blue: '#bd93f9',
    magenta: '#ff79c6',
    cyan: '#8be9fd',
    white: '#f8f8f2',
    brightBlack: '#6272a4',
    brightRed: '#ff6e6e',
    brightGreen: '#69ff94',
    brightYellow: '#ffffa5',
    brightBlue: '#d6acff',
    brightMagenta: '#ff92df',
    brightCyan: '#a4ffff',
    brightWhite: '#ffffff',
  },
  nord: {
    black: '#3b4252',
    red: '#bf616a',
    green: '#a3be8c',
    yellow: '#ebcb8b',
    blue: '#81a1c1',
    magenta: '#b48ead',
    cyan: '#88c0d0',
    white: '#e5e9f0',
    brightBlack: '#4c566a',
    brightRed: '#bf616a',
    brightGreen: '#a3be8c',
    brightYellow: '#ebcb8b',
    brightBlue: '#81a1c1',
    brightMagenta: '#b48ead',
    brightCyan: '#8fbcbb',
    brightWhite: '#eceff4',
  },
  monokai: {
    black: '#272822',
    red: '#f92672',
    green: '#a6e22e',
    yellow: '#f4bf75',
    blue: '#66d9ef',
    magenta: '#ae81ff',
    cyan: '#a1efe4',
    white: '#f8f8f2',
    brightBlack: '#75715e',
    brightRed: '#f92672',
    brightGreen: '#a6e22e',
    brightYellow: '#f4bf75',
    brightBlue: '#66d9ef',
    brightMagenta: '#ae81ff',
    brightCyan: '#a1efe4',
    brightWhite: '#f9f8f5',
  },
  gruvbox: {
    black: '#282828',
    red: '#cc241d',
    green: '#98971a',
    yellow: '#d79921',
    blue: '#458588',
    magenta: '#b16286',
    cyan: '#689d6a',
    white: '#a89984',
    brightBlack: '#928374',
    brightRed: '#fb4934',
    brightGreen: '#b8bb26',
    brightYellow: '#fabd2f',
    brightBlue: '#83a598',
    brightMagenta: '#d3869b',
    brightCyan: '#8ec07c',
    brightWhite: '#ebdbb2',
  },
  'tokyo-night': {
    black: '#15161e',
    red: '#f7768e',
    green: '#9ece6a',
    yellow: '#e0af68',
    blue: '#7aa2f7',
    magenta: '#bb9af7',
    cyan: '#7dcfff',
    white: '#a9b1d6',
    brightBlack: '#414868',
    brightRed: '#f7768e',
    brightGreen: '#9ece6a',
    brightYellow: '#e0af68',
    brightBlue: '#7aa2f7',
    brightMagenta: '#bb9af7',
    brightCyan: '#7dcfff',
    brightWhite: '#c0caf5',
  },
  nightfox: {
    black: '#393b44',
    red: '#c94f6d',
    green: '#81b29a',
    yellow: '#dbc074',
    blue: '#719cd6',
    magenta: '#9d79d6',
    cyan: '#63cdcf',
    white: '#dfdfe0',
    brightBlack: '#575860',
    brightRed: '#d16983',
    brightGreen: '#8ebaa4',
    brightYellow: '#e0c989',
    brightBlue: '#86abdc',
    brightMagenta: '#baa1e2',
    brightCyan: '#7ad5d6',
    brightWhite: '#e4e4e5',
  },
  sonokai: {
    black: '#181819',
    red: '#fc5d7c',
    green: '#9ed072',
    yellow: '#e7c664',
    blue: '#76cce0',
    magenta: '#b39df3',
    cyan: '#f39660',
    white: '#e2e2e3',
    brightBlack: '#7f8490',
    brightRed: '#fc5d7c',
    brightGreen: '#9ed072',
    brightYellow: '#e7c664',
    brightBlue: '#76cce0',
    brightMagenta: '#b39df3',
    brightCyan: '#f39660',
    brightWhite: '#e2e2e3',
  },
};

/** The names of the built-in themes. */
/** Each theme's name as the editor shows it. */
export const THEME_LABELS: Record<ThemeName, string> = {
  default: 'Default',
  'solarized-dark': 'Solarized Dark',
  'solarized-light': 'Solarized Light',
  dracula: 'Dracula',
  nord: 'Nord',
  monokai: 'Monokai',
  gruvbox: 'Gruvbox',
  'tokyo-night': 'Tokyo Night',
  nightfox: 'Nightfox',
  sonokai: 'Sonokai',
};

export function themeNames(): ThemeName[] {
  return Object.keys(THEMES) as ThemeName[];
}

/** A resolved theme. Unknown theme names fall back to dracula, like the editor. */
export class Theme {
  /** The 16 colours in `ANSI_NAMES` order. */
  readonly colors: readonly string[];

  private constructor(colors: AnsiColors) {
    this.colors = ANSI_NAMES.map((n) => colors[n]);
  }

  static named(name: string): Theme {
    const known = Object.prototype.hasOwnProperty.call(THEMES, name);
    return new Theme(THEMES[(known ? name : 'dracula') as ThemeName]);
  }

  /** Resolve a design colour: `#rrggbb`, `#rgb` or an ANSI colour name. */
  color(value: string): string | undefined {
    if (value.startsWith('#')) return parseHex(value);
    const i = (ANSI_NAMES as readonly string[]).indexOf(value);
    return i < 0 ? undefined : parseHex(this.colors[i]);
  }

  /** The canvas background (the theme's `black`), as in the web editor. */
  background(): string {
    return parseHex(this.colors[0])!;
  }

  /** Which of the theme's 16 ANSI colours `c` is, if it is one exactly. */
  ansiIndex(c: string): number | undefined {
    const i = this.colors.findIndex((h) => parseHex(h) === c);
    return i < 0 ? undefined : i;
  }

  /** The theme's ANSI colour nearest to `c` (by distance in RGB); the first of equals. */
  nearestAnsi(c: string | undefined): number {
    const rgb = c === undefined ? undefined : toRgb(c);
    if (!rgb) return 7;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < 16; i++) {
      const o = toRgb(parseHex(this.colors[i]) ?? '');
      const d = o ? distance(rgb, o) : Infinity;
      if (d < bestD) {
        best = i;
        bestD = d;
      }
    }
    return best;
  }

  /** The theme's default foreground (its `white`). */
  foreground(): string {
    return parseHex(this.colors[7])!;
  }

  /** The theme's muted colour (its `brightBlack`), for hints and separators. */
  muted(): string {
    return parseHex(this.colors[8])!;
  }
}

export type Rgb = [number, number, number];

/** Squared distance between two colours in RGB. */
export function distance(a: Rgb, b: Rgb): number {
  const d = (x: number, y: number) => (x - y) ** 2;
  return d(a[0], b[0]) + d(a[1], b[1]) + d(a[2], b[2]);
}

/**
 * The xterm 256-colour index nearest to an RGB colour: the 6x6x6 cube
 * (16 to 231, levels 0, 95, 135, 175, 215, 255) or the grey ramp (232 to 255,
 * 8 to 238 in steps of 10), whichever is closer. Indices 0 to 15 are left
 * out: terminals theme them.
 */
/** The six levels of each channel in xterm's 6x6x6 colour cube. */
export const XTERM_LEVELS = [0, 95, 135, 175, 215, 255];

export function xterm256(r: number, g: number, b: number): number {
  const LEVELS = XTERM_LEVELS;
  const near = (v: number) => {
    let best = 0;
    for (let i = 1; i < 6; i++) if (Math.abs(LEVELS[i] - v) < Math.abs(LEVELS[best] - v)) best = i;
    return best;
  };
  const [ri, gi, bi] = [near(r), near(g), near(b)];
  const cube: Rgb = [LEVELS[ri], LEVELS[gi], LEVELS[bi]];
  const avg = Math.floor((r + g + b) / 3);
  const gi_ = Math.min(Math.max(Math.trunc((avg - 8) / 10), 0), 23);
  const greyV = (i: number) => 8 + 10 * i;
  // The nearer of the two grey steps around the average.
  const gstep =
    gi_ < 23 && Math.abs(greyV(gi_ + 1) - avg) < Math.abs(greyV(gi_) - avg) ? gi_ + 1 : gi_;
  const grey: Rgb = [greyV(gstep), greyV(gstep), greyV(gstep)];
  return distance([r, g, b], grey) < distance([r, g, b], cube)
    ? 232 + gstep
    : 16 + 36 * ri + 6 * gi + bi;
}

/** Rust's `u8::from_str_radix(s, 16)`: an optional `+`, then hex digits. */
function hexByte(s: string): number | undefined {
  const m = /^\+?([0-9a-fA-F]+)$/.exec(s);
  return m ? parseInt(m[1], 16) : undefined;
}

/** `#rrggbb` or `#rgb` as a "#rrggbb" colour in lower case. */
export function parseHex(hex: string): string | undefined {
  if (!hex.startsWith('#')) return undefined;
  const h = hex.slice(1);
  // Rust measures in bytes and slices on them; a non-ASCII value never parses
  // here (in Rust it fails, or panics on a cut character).
  // eslint-disable-next-line no-control-regex
  if (!/^[\x00-\x7f]*$/.test(h)) return undefined;
  let digits: number[];
  if (h.length === 6) {
    const parts = [0, 1, 2].map((i) => hexByte(h.slice(i * 2, i * 2 + 2)));
    if (parts.some((p) => p === undefined)) return undefined;
    digits = parts as number[];
  } else if (h.length === 3) {
    if (!/^[0-9a-fA-F]{3}$/.test(h)) return undefined;
    digits = Array.from(h, (c) => parseInt(c, 16) * 17);
  } else {
    return undefined;
  }
  return '#' + digits.map((d) => d.toString(16).padStart(2, '0')).join('');
}

/** A "#rrggbb" colour as numbers. */
export function toRgb(c: string): Rgb | undefined {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(c);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : undefined;
}
