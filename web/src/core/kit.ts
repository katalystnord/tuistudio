// The TUIStudio kit (kit.rs in the Rust core): how each component draws its
// content from its data.
//
// The renderer reads a design's props, builds the data below and calls these
// functions; code generators turn the same data into a framework's calls.
//
// Positions are design cells: (0, 0) is the top-left of the design, which a
// program puts at the top-left of the area it draws into. `Area` may reach
// past the design's edges; what falls outside the area drawn into is left
// out.
//
// The Rust source is cut into parts by `// @part name: needs` lines, so a
// generated module carries only what its design uses. The same markers are
// kept here, so the two read side by side.

// @part base:
import { Buffer, Modifier, Style, charWidth, type Color, type Rect } from './cells';
import { textWidth } from '../utils/layout/measure';

/** A box in design cells; it may be empty or reach past the design's edges. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const area = (x: number, y: number, w: number, h: number): Area => ({ x, y, w, h });

/** A line of text in styled runs. */
export type Line = [string, Style][];

/** Where content goes along one axis of its box. */
export type Align = 'start' | 'center' | 'end';

/** The space before content of some size in `free` spare cells. */
export function offset(align: Align, free: number): number {
  switch (align) {
    case 'start':
      return 0;
    case 'center':
      return Math.trunc(Math.max(free, 0) / 2);
    case 'end':
      return Math.max(free, 0);
  }
}

/** The width of `s` in terminal cells. */
export function width(s: string): number {
  return textWidth(s);
}

export function lineWidth(line: Line): number {
  return line.reduce((sum, [t]) => sum + width(t), 0);
}

/**
 * Where one entry is: `rows` lines from line `first`, columns `from` up to
 * `to` counted from where its first line starts.
 */
export interface Entry {
  first: number;
  rows: number;
  from: number;
  to: number;
}

/** The whole width of the box on line `line`. */
export function entryRow(line: number): Entry {
  // i32::MIN / 2 and i32::MAX / 2, as in Rust.
  return { first: line, rows: 1, from: -1073741824, to: 1073741823 };
}

/**
 * A component's content: lines placed as one block in the component's box
 * (`h`, `v`), each line inside the block by `line`.
 */
export class Lines {
  lines: Line[];
  h: Align;
  v: Align;
  line: Align;
  /**
   * What a program can pick in it (a list's items, a menu's entries, the
   * tabs), in order: entry `k` is the `k`th item.
   */
  entries: Entry[] = [];

  constructor(lines: Line[], h: Align, v: Align, line: Align) {
    this.lines = lines;
    this.h = h;
    this.v = v;
    this.line = line;
  }

  /**
   * Where the block goes in `at`: its left and top cells, its width and
   * height, and the width of each line.
   */
  private place(at: Area): [number, number, number, number, number[]] {
    const widths = this.lines.map(lineWidth);
    const blockW = Math.min(
      widths.reduce((m, w) => Math.max(m, w), 0),
      at.w
    );
    const blockH = Math.min(this.lines.length, at.h);
    const bx = at.x + offset(this.h, at.w - blockW);
    const by = at.y + offset(this.v, at.h - blockH);
    return [bx, by, blockW, blockH, widths];
  }

  /** The entry at design cell (`x`, `y`) when drawn into `at`, if any. */
  entryAt(at: Area, x: number, y: number): number | undefined {
    if (x < at.x || x >= at.x + at.w || y < at.y || y >= at.y + at.h) return undefined;
    const [bx, by, blockW, blockH, widths] = this.place(at);
    const i = this.entries.findIndex((e) => {
      const line = e.first;
      const onRow = y >= by + line && y < by + line + e.rows && y < by + blockH;
      const start = bx + offset(this.line, blockW - (widths[e.first] ?? 0));
      return onRow && x >= start + e.from && x < start + e.to;
    });
    return i < 0 ? undefined : i;
  }

  /**
   * Draw into `at` (design cells) of the design drawn at `area` of `buf`,
   * clipped to `at` and to `area`.
   */
  draw(buf: Buffer, area: Rect, at: Area): void {
    if (at.w <= 0 || at.h <= 0) return;
    const [bx, by, blockW, blockH, widths] = this.place(at);
    this.lines.slice(0, blockH).forEach((line, i) => {
      let x = bx + offset(this.line, blockW - widths[i]);
      for (const [text, style] of line) x = put(buf, area, x, by + i, text, style, at);
    });
  }
}

/**
 * Write `text` at design cell (x, y), clipped to `clip` and to the design
 * drawn at `area` of `buf`; returns the cell after it. A wide character
 * that does not fit whole is left out. A zero-width character (a combining
 * mark, a variation selector, a joiner) joins the cell before it, as in a
 * terminal; control characters are dropped.
 */
export function put(
  buf: Buffer,
  area: Rect,
  x: number,
  y: number,
  text: string,
  style: Style,
  clip: Area
): number {
  const left = Math.max(clip.x, 0);
  const top = Math.max(clip.y, 0);
  const right = Math.min(clip.x + clip.w, area.width);
  const bottom = Math.min(clip.y + clip.h, area.height);
  const cell = (cx: number, cy: number) => buf.get(area.x + cx, area.y + cy);
  let cx = x;
  // The cell written last, if the character before was drawn.
  let last: [number, number] | undefined;
  for (const ch of text) {
    const w = charWidth(ch);
    if (w === undefined) continue;
    if (w === 0) {
      if (last) {
        const c = cell(last[0], last[1]);
        c.setSymbol(c.symbol + ch);
      }
      continue;
    }
    last = undefined;
    if (y >= top && y < bottom && cx >= left && cx + w <= right) {
      cell(cx, y).setSymbol(ch).setStyle(style);
      for (let k = 1; k < w; k++) {
        cell(cx + k, y).reset();
        cell(cx + k, y).setStyle(style);
      }
      last = [cx, y];
    }
    cx += w;
  }
  return cx;
}

/** `s` with the foreground colour `c`, if there is one. */
export function withFg(s: Style, c: Color): Style {
  return c === undefined ? s : s.withFg(c);
}

/** The first characters of `s` that fit in `w` cells. */
export function takeWidth(s: string, w: number): string {
  let out = '';
  let used = 0;
  for (const ch of s) {
    const cw = charWidth(ch) ?? 0;
    if (used + cw > w) break;
    used += cw;
    out += ch;
  }
  return out;
}

/** `s` padded with spaces to `w` cells. */
export function padTo(s: string, w: number): string {
  return s + ' '.repeat(Math.max(w - Math.max(width(s), 0), 0));
}

/**
 * A number as JavaScript's `String(n)` writes it, for the common cases; the
 * rest as Rust's `{}` writes an f64 (never in exponent form).
 */
export function number(n: number): string {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(Math.trunc(n) + 0);
  return rustFloat(n);
}

/** An f64 as Rust's `Display` writes it: the shortest digits, no exponent. */
function rustFloat(n: number): string {
  if (Number.isNaN(n)) return 'NaN';
  if (!Number.isFinite(n)) return n > 0 ? 'inf' : '-inf';
  const s = String(n);
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (!m) return s;
  const [, sign, lead, frac = '', expS] = m;
  const digits = lead + frac;
  const exp = Number(expS);
  if (exp < 0) return `${sign}0.${'0'.repeat(-exp - 1)}${digits}`;
  const point = 1 + exp;
  return point >= digits.length
    ? sign + digits + '0'.repeat(point - digits.length)
    : `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

// @part text:
/**
 * Word wrap to `columns` columns, keeping explicit newlines; words longer than
 * a line are broken.
 */
export function wrap(text: string, columns: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    // `placed`: a word is on the line, even an empty one, so the spaces a
    // paragraph starts with are kept (split(' ') makes them empty words).
    let line = '';
    let used = 0;
    let placed = false;
    for (const word of para.split(' ')) {
      const ww = width(word);
      const need = placed ? used + 1 + ww : ww;
      if (need <= columns) {
        if (placed) line += ' ';
        line += word;
        used = need;
        placed = true;
        continue;
      }
      if (placed) {
        out.push(line);
        line = '';
      }
      let rest = word;
      while (width(rest) > columns) {
        let head = takeWidth(rest, Math.max(columns, 1));
        // Not in Rust, which loops forever here: a character wider than the
        // line goes on a line of its own (as the layout engine's wrap does).
        if (head === '') head = Array.from(rest)[0];
        rest = rest.slice(head.length);
        out.push(head);
      }
      used = width(rest);
      line = rest;
      placed = rest !== '';
    }
    out.push(line);
  }
  return out;
}

/**
 * The lines a Text shows in `columns` columns: its content wrapped, or
 * "Text" when it is empty. The layout counts these for a Text's height.
 */
export function textLines(content: string, columns: number): string[] {
  return wrap(content === '' ? 'Text' : content, Math.max(columns, 1));
}

/** A Text's content wrapped to the box's width (`width`), aligned. */
export function text(content: string, columns: number, align: Align, style: Style): Lines {
  const lines = textLines(content, columns).map((l): Line => [[l, style]]);
  return new Lines(lines, align, 'center', align);
}

// @part button:
/** A Button's label and icons. */
export interface Button {
  label: string;
  iconLeft: string;
  iconRight: string;
  /** Shown after the left icon when the icon is set apart (`separated`). */
  number?: string;
  /** The left icon set apart from the label by a bar. */
  separated: boolean;
  disabled: boolean;
}

/** A Button's label, centred in the box inside its border. */
export function button(b: Button, style: Style): Lines {
  const label = b.label === '' ? 'Button' : b.label;
  const right = b.iconRight === '' ? '' : ` ${b.iconRight}`;
  let shown: string;
  if (b.separated && b.iconLeft !== '') {
    const left = b.number !== undefined ? `${b.iconLeft} ${b.number}` : b.iconLeft;
    shown = `${left} │ ${label}${right}`;
  } else {
    const left = b.iconLeft === '' ? '' : `${b.iconLeft} `;
    shown = `${left}${label}${right}`;
  }
  // Disabled is dim and never bold: terminals disagree on showing both
  // (ECMA-48 makes them one setting, the last one wins).
  const st = b.disabled
    ? style.withoutModifier(Modifier.BOLD).withModifier(Modifier.DIM)
    : style.withModifier(Modifier.BOLD);
  return new Lines([[[shown, st]]], 'center', 'center', 'center');
}

// @part input:
/** A TextInput's text, or its placeholder while it is empty. */
export interface Input {
  value: string;
  placeholder: string;
}

export function input(i: Input, style: Style): Lines {
  let shown: string;
  let inner: Style;
  if (i.value !== '') {
    [shown, inner] = [i.value, style];
  } else if (i.placeholder !== '') {
    [shown, inner] = [i.placeholder, style.withModifier(Modifier.DIM)];
  } else {
    [shown, inner] = ['___________', style.withModifier(Modifier.DIM)];
  }
  const line: Line = [
    ['[', style],
    [shown, inner],
    [']', style],
  ];
  return new Lines([line], 'center', 'center', 'start');
}

// @part select:
/** A Select's options and the chosen one (empty: the first). */
export interface Select {
  options: string[];
  value: string;
}

export function select(s: Select, style: Style, muted: Style): Lines {
  const shown = s.value !== '' ? s.value : (s.options[0] ?? 'Select');
  return new Lines(
    [
      [
        [shown, style],
        [' ▼', muted],
      ],
    ],
    'center',
    'center',
    'start'
  );
}

// @part progress:
/** A ProgressBar's value out of `max`. */
export interface Progress {
  value: number;
  max: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * The bar and the numbers; the bar is at most 20 cells, shorter in a
 * narrow box (`columns`) so the numbers still fit.
 */
export function progress(p: Progress, columns: number, style: Style): Lines {
  const max = p.max === 0 ? 100 : p.max;
  const numbers = ` ${number(p.value)}/${number(max)}`;
  const bar = clamp(columns - 2 - width(numbers), 1, 20);
  // `as usize` in Rust: NaN becomes 0.
  const filled = clamp(Math.floor((p.value / max) * bar), 0, bar) || 0;
  const line = `[${'█'.repeat(filled)}${'░'.repeat(bar - filled)}]${numbers}`;
  return new Lines([[[line, style]]], 'center', 'center', 'start');
}

// @part check:
/** A Checkbox's or Radio's state and label. */
export interface Check {
  checked: boolean;
  label: string;
}

/** How a Checkbox or Radio looks: the design's icons and colours. */
export interface CheckLook {
  on: string;
  off: string;
  /** The brackets around the icon, if shown. */
  brackets?: [string, string];
  onColor: Color;
  offColor: Color;
  labelColor: Color;
}

export function check(c: Check, look: CheckLook, style: Style): Lines {
  const icon0 = c.checked ? look.on : look.off;
  const icon = look.brackets ? `${look.brackets[0]}${icon0}${look.brackets[1]}` : icon0;
  const color = c.checked ? look.onColor : look.offColor;
  const line: Line = [
    [icon, withFg(style, color)],
    [` ${c.label}`, withFg(style, look.labelColor)],
  ];
  return new Lines([line], 'start', 'center', 'start');
}

// @part toggle:
/** A Toggle's state and label. */
export interface Toggle {
  on: boolean;
  label: string;
}

/** `onColor` colours the knob while it is on. */
export function toggle(t: Toggle, style: Style, onColor: Color): Lines {
  const label = t.label === '' ? 'Toggle' : t.label;
  const [knob, color] = t.on ? ['[ ●]', onColor] : ['[● ]', undefined];
  const line: Line = [
    [knob, withFg(style, color)],
    [` ${label}`, style],
  ];
  return new Lines([line], 'start', 'center', 'start');
}

// @part table:
/** A Table's column headings and rows of cells. */
export interface Table {
  columns: string[];
  rows: string[][];
}

/**
 * The heading, a rule and the rows. The columns share the table's whole
 * width (`outerWidth`, border and padding included) evenly; a cell too
 * long for its column ends in an ellipsis.
 */
export function table(t: Table, outerWidth: number, style: Style, muted: Style): Lines {
  const k = Math.max(t.columns.length, 1);
  const colW = Math.max(Math.trunc(Math.max(outerWidth - (k + 1), k) / k), 3);
  const fit = (s: string) => (width(s) > colW ? `${takeWidth(s, colW - 1)}…` : padTo(s, colW));
  const lines: Line[] = [
    [[t.columns.map(fit).join(' '), muted]],
    [[t.columns.map(() => '─'.repeat(colW)).join('┼'), muted]],
  ];
  for (const row of t.rows) {
    const cells = t.columns.map((_, i) => fit(row[i] ?? ''));
    lines.push([[cells.join(' '), style]]);
  }
  return new Lines(lines, 'center', 'center', 'start');
}

// @part tabs:
/** One tab: `icon label ● hotkey`. */
export interface Tab {
  label: string;
  icon: string;
  /** A dot after the label, for a tab that wants attention. */
  status: boolean;
  hotkey: string;
}

export function tabText(tab: Tab): string {
  const label = tab.label === '' ? 'Tab' : tab.label;
  const icon = tab.icon === '' ? '' : `${tab.icon} `;
  const status = tab.status ? ' ●' : '';
  const hotkey = tab.hotkey === '' ? '' : ` ${tab.hotkey}`;
  return `${icon}${label}${status}${hotkey}`;
}

/** A row of tabs and which one is active. */
export interface Tabs {
  tabs: Tab[];
  active: number;
}

/**
 * Three rows of tab outlines across the box (`columns`); the active tab is
 * open at the bottom. `justify` places the row; at the start the baseline
 * runs on to the right edge.
 */
export function tabs(t: Tabs, columns: number, justify: Align, style: Style): Lines {
  let top = '';
  let mid = '';
  let bot = '';
  const spans: [number, number][] = [];
  t.tabs.forEach((tab, i) => {
    const txt = tabText(tab);
    const inner = width(txt) + 2;
    const start = width(top);
    spans.push([start, start + inner + 2]);
    top += `╭${'─'.repeat(inner)}╮`;
    mid += `│ ${txt} │`;
    bot += i === t.active ? `╯${' '.repeat(inner)}╰` : `┴${'─'.repeat(inner)}┴`;
  });
  const free = Math.max(columns - width(top), 0);
  const lead = offset(justify, free);
  const trail = free - lead;
  const row = (s: string, fill: string) => `${fill.repeat(lead)}${s}${fill.repeat(trail)}`;
  const bottom = row(bot, '─');
  const lines = [row(top, ' '), row(mid, ' '), bottom].map((l): Line => [[l, style]]);
  const out = new Lines(lines, 'start', 'start', 'start');
  out.entries = spans.map(([from, to]) => ({
    first: 0,
    rows: 3,
    from: lead + from,
    to: lead + to,
  }));
  return out;
}

// @part menu:
/** One menu entry, with its own colours when the design gives them. */
export interface MenuItem {
  label: string;
  icon: string;
  hotkey: string;
  /** A rule after the entry. */
  separator: boolean;
  textColor?: Color;
  selectedTextColor?: Color;
  fillColor?: Color;
  selectedFillColor?: Color;
  fillTextColor?: Color;
  selectedFillTextColor?: Color;
}

/** A Menu's entries and which one is selected. */
export interface Menu {
  items: MenuItem[];
  selected: number;
}

/**
 * How a menu is drawn: plain; `filled`, each entry on a coloured background
 * (in a row); or `line`, each entry in a rounded outline (in a row).
 */
export type MenuStyle = 'plain' | 'filled' | 'line';

/** How a Menu looks: the design's choices. */
export interface MenuLook {
  /** Entries in a row rather than a column. */
  row: boolean;
  style: MenuStyle;
  /** Cells between entries in a row. */
  gap: number;
  /** Where a row goes across and down the box. */
  justify: Align;
  align: Align;
}

/** Rust's `MenuLook::default()`. */
export const defaultMenuLook = (): MenuLook => ({
  row: false,
  style: 'plain',
  gap: 0,
  justify: 'start',
  align: 'start',
});

/**
 * A column of entries, the selected one marked (`▶`) and bold, hotkeys at
 * the right edge of the box (`columns`); or a row of entries.
 */
export function menu(m: Menu, look: MenuLook, columns: number, style: Style, muted: Style): Lines {
  const color = (sel: boolean, normal: Color, selected: Color) => (sel ? selected : normal);
  if (look.row) {
    const gap = ' '.repeat(look.gap);
    const tall = look.style === 'line';
    const rows: Line[] = Array.from({ length: tall ? 3 : 1 }, () => []);
    const entries: Entry[] = [];
    m.items.forEach((item, i) => {
      const sel = i === m.selected;
      const start = lineWidth(rows[0]);
      const icon = item.icon === '' ? '' : `${item.icon} `;
      const body = `${icon}${item.label}${item.hotkey === '' ? '' : ` ${item.hotkey}`}`;
      const textColor = color(sel, item.textColor, item.selectedTextColor);
      switch (look.style) {
        case 'filled': {
          const bg = color(sel, item.fillColor, item.selectedFillColor) ?? '#ffffff';
          const fg = color(sel, item.fillTextColor, item.selectedFillTextColor) ?? '#000000';
          rows[0].push([` ${body} `, style.withFg(fg).withBg(bg)]);
          break;
        }
        case 'line': {
          const st = withFg(style, textColor);
          const w = width(body);
          rows[0].push([`╭${'─'.repeat(w + 2)}╮`, st]);
          rows[1].push([`│ ${body} │`, st]);
          rows[2].push([`╰${'─'.repeat(w + 2)}╯`, st]);
          break;
        }
        case 'plain':
          rows[0].push([`${icon}${item.label}`, withFg(style, textColor)]);
          if (item.hotkey !== '') rows[0].push([` ${item.hotkey}`, muted]);
          break;
      }
      entries.push({ first: 0, rows: rows.length, from: start, to: lineWidth(rows[0]) });
      if (i + 1 < m.items.length) {
        const ruleRow = tall ? 1 : 0;
        const between = item.separator ? `${gap}│${gap}` : gap;
        const blank = ' '.repeat(width(between));
        rows.forEach((row, r) => {
          if (item.separator && r === ruleRow) row.push([between, muted]);
          else row.push([blank, style]);
        });
      }
    });
    const v = tall ? 'start' : look.align;
    const out = new Lines(rows, look.justify, v, 'start');
    out.entries = entries;
    return out;
  }

  const lines: Line[] = [];
  const entries: Entry[] = [];
  const w = Math.max(columns, 0);
  m.items.forEach((item, i) => {
    entries.push(entryRow(lines.length));
    const sel = i === m.selected;
    let st = withFg(style, color(sel, item.textColor, item.selectedTextColor));
    if (sel) st = st.withModifier(Modifier.BOLD);
    const left = `${sel ? '▶ ' : '  '}${item.icon === '' ? '' : `${item.icon} `}${item.label}`;
    const line: Line = [[left, st]];
    if (item.hotkey !== '') {
      const room = w - width(left) - width(item.hotkey);
      line.push([' '.repeat(Math.max(room, 1)), st]);
      line.push([item.hotkey, muted]);
    }
    lines.push(line);
    if (item.separator && i + 1 < m.items.length) lines.push([['─'.repeat(w), muted]]);
  });
  const out = new Lines(lines, 'start', 'center', 'start');
  out.entries = entries;
  return out;
}

// @part list:
/** One list entry. */
export interface ListItem {
  label: string;
  icon: string;
  hotkey: string;
}

/** A List's entries and which one is selected (shown reversed). */
export interface List {
  items: ListItem[];
  selected: number;
}

/** The entries as a block, placed across (`h`) and down (`v`) the box. */
export function list(l: List, h: Align, v: Align, style: Style, muted: Style): Lines {
  const lines = l.items.map((item, i): Line => {
    const st = i === l.selected ? style.withModifier(Modifier.REVERSED) : style;
    const icon = item.icon === '' ? '' : `${item.icon} `;
    const line: Line = [[`${icon}${item.label}`, st]];
    if (item.hotkey !== '') line.push([` ${item.hotkey}`, muted]);
    return line;
  });
  const out = new Lines(lines, h, v, h);
  out.entries = l.items.map((_, i) => entryRow(i));
  return out;
}

// @part breadcrumb:
/** One step of a Breadcrumb. */
export interface Crumb {
  label: string;
  icon: string;
}

/** A Breadcrumb's steps and what goes between them. */
export interface Breadcrumb {
  items: Crumb[];
  separator: string;
}

/**
 * The steps in a line; when they do not fit the box (`columns`), the middle
 * ones become `…`.
 */
export function breadcrumb(b: Breadcrumb, columns: number, style: Style, muted: Style): Lines {
  const sep = b.separator === '' ? '/' : b.separator;
  const part = (c: Crumb) => (c.icon === '' ? c.label : `${c.icon} ${c.label}`);
  const tooLong = width(b.items.map(part).join(sep)) > columns;
  const line: Line = [];
  b.items.forEach((c, k) => {
    const last = k + 1 === b.items.length;
    const shown = tooLong && !last && k > 0 ? '…' : part(c);
    line.push([shown, style]);
    if (!last) line.push([sep, muted]);
  });
  return new Lines([line], 'start', 'start', 'start');
}

// @part tree:
/** One node of a Tree and the nodes under it. */
export interface TreeItem {
  label: string;
  children: TreeItem[];
}

/** A Tree's top-level nodes. */
export interface Tree {
  items: TreeItem[];
}

/** Every node on its own row, with guide lines, from the top left. */
export function tree(t: Tree, style: Style): Lines {
  const rows = (item: TreeItem, prefix: string, last: boolean, out: string[]) => {
    out.push(`${prefix}${last ? '╰╼' : '├╼'} ${item.label}`);
    const childPrefix = `${prefix}${last ? '   ' : '│  '}`;
    item.children.forEach((c, i) => rows(c, childPrefix, i + 1 === item.children.length, out));
  };
  const out = ['┬'];
  t.items.forEach((it, i) => rows(it, '', i + 1 === t.items.length, out));
  // Top left in its box, as a terminal tree is; it was centred, which split
  // it from its root's guide line in a box taller or wider than it.
  return new Lines(
    out.map((r): Line => [[r, style]]),
    'start',
    'start',
    'start'
  );
}
