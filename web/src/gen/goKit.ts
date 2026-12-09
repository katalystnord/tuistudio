// The kit in generated Go (go_kit.rs in tuistudio-rs crates/gen):
// `tuistudio_kit.go`, the same file for every design, written beside the
// design files; the components' data as Go literals; and the drawing steps as
// calls on its `Buffer`. The Go kit is a port of the core's kit and renderer,
// checked against them by the targets' screen comparisons. `kits/go/
// tuistudio_kit.go` is tuistudio-rs crates/gen/kits/go/tuistudio_kit.go as it is.

import {
  ANSI_NAMES,
  Modifier,
  borderChars,
  type Align,
  type Area,
  type BorderChars,
  type Data,
  type Gradient,
  type Op,
  type Style,
  type Theme,
  type kit,
} from '../core';
import KIT_SOURCE from './kits/go/tuistudio_kit.go?raw';
import { goString, hex2, pascal, rgbOf, rustF64 } from './text';

/** The file the design files draw with. */
export const KIT_FILE = 'tuistudio_kit.go';

/** `tuistudio_kit.go` for Go package `pkg`. */
export function kitFile(pkg: string): string {
  return KIT_SOURCE.replace('package tuistudio', `package ${pkg}`);
}

/** The names the kit declares, which a design's own names keep clear of. */
export const KIT_NAMES = new Set([
  'Align', 'Area', 'Bold', 'Border', 'BorderSet', 'Breadcrumb', 'Buffer', 'Button', 'Cell',
  'Check', 'CheckLook', 'Color', 'Crumb', 'CrossedOut', 'Dim', 'Entry', 'Gradient', 'Input',
  'Italic', 'Line', 'Lines', 'List', 'ListItem', 'Menu', 'MenuItem', 'MenuLook', 'MenuStyle',
  'Modifier', 'Progress', 'Reversed', 'Select', 'Span', 'Stop', 'Style', 'Tab', 'Table', 'Tabs',
  'TextLines', 'Toggle', 'Tree', 'TreeItem', 'Underlined', 'Width', 'NewBuffer',
]); // prettier-ignore

export function align(a: Align): string {
  return a === 'start' ? 'AlignStart' : a === 'center' ? 'AlignCenter' : 'AlignEnd';
}

/** `Area{...}` for a design box. */
export function areaLiteral(a: Area): string {
  return `Area{${a.x}, ${a.y}, ${a.w}, ${a.h}}`;
}

const number = rustF64;

/** A struct literal of the fields that are not zero. */
function literal(ty: string, fields: [string, string, boolean][]): string {
  const set = fields.filter(([, , zero]) => !zero).map(([k, v]) => `${k}: ${v}`);
  return `${ty}{${set.join(', ')}}`;
}

/** A slice literal; `ty` is the element type. */
function slice(ty: string, items: string[]): string {
  return `[]${ty}{${items.join(', ')}}`;
}

/** An element in a slice literal: `Tab{...}` written as `{...}`. */
function elided(lit: string, ty: string): string {
  return lit.startsWith(ty) ? lit.slice(ty.length) : lit;
}

export function modifiers(m: number): string | undefined {
  const names = (
    [
      [Modifier.BOLD, 'Bold'],
      [Modifier.DIM, 'Dim'],
      [Modifier.ITALIC, 'Italic'],
      [Modifier.UNDERLINED, 'Underlined'],
      [Modifier.REVERSED, 'Reversed'],
      [Modifier.CROSSED_OUT, 'CrossedOut'],
    ] as const
  )
    .filter(([f]) => (m & f) === f)
    .map(([, n]) => n);
  return names.length > 0 ? names.join(' | ') : undefined;
}

const sameChars = (a: BorderChars, b: BorderChars) =>
  a.h === b.h && a.v === b.v && a.tl === b.tl && a.tr === b.tr && a.bl === b.bl && a.br === b.br;

/** Writes Go for one design: colours get names from the theme and are declared where used. */
export class Go {
  readonly theme: Theme;
  /** Colours used ("#rrggbb"): their Go names. */
  colors = new Map<string, string>();
  /** Write colours in place (`&Color{...}`) rather than by name: for values outside `Draw`. */
  inline = false;

  constructor(theme: Theme) {
    this.theme = theme;
  }

  /** A colour's Go name (a `*Color`): the theme's name for it, else its hex. */
  color(c: string | undefined): string {
    if (c === undefined) return 'nil';
    const [r, g, b] = rgbOf(c);
    if (this.inline) return `&Color{0x${hex2(r)}, 0x${hex2(g)}, 0x${hex2(b)}}`;
    const known = this.colors.get(c);
    if (known !== undefined) return known;
    const i = this.theme.ansiIndex(c);
    let base: string;
    if (i !== undefined) {
      const p = pascal(ANSI_NAMES[i]);
      base = p.charAt(0).toLowerCase() + p.slice(1);
    } else {
      base = `rgb${hex2(r)}${hex2(g)}${hex2(b)}`;
    }
    this.colors.set(c, base);
    return base;
  }

  /** The colour declarations for the colours used so far. */
  palette(indent: string): string {
    let out = '';
    for (const c of [...this.colors.keys()].sort()) {
      const [r, g, b] = rgbOf(c);
      out += `${indent}${this.colors.get(c)} := &Color{0x${hex2(r)}, 0x${hex2(g)}, 0x${hex2(b)}}\n`;
    }
    return out;
  }

  style(s: Style): string {
    const fg = s.fg !== undefined ? this.color(s.fg) : undefined;
    const bg = s.bg !== undefined ? this.color(s.bg) : undefined;
    const add = modifiers(s.addModifier);
    const sub = modifiers(s.subModifier);
    return literal('Style', [
      ['Fg', fg ?? '', fg === undefined],
      ['Bg', bg ?? '', bg === undefined],
      ['Add', add ?? '', add === undefined],
      ['Sub', sub ?? '', sub === undefined],
    ]);
  }

  private line(line: kit.Line): string {
    const spans = line.map(([t, s]) => `{${goString(t)}, ${this.style(s)}}`);
    return `{${spans.join(', ')}}`;
  }

  /** Fixed lines (content with no data, text from the core). */
  lines(lines: kit.Line[], h: Align, v: Align, line: Align): string {
    const ls = lines.map((l) => this.line(l));
    return literal('Lines', [
      ['Lines', slice('Line', ls), lines.length === 0],
      ['H', align(h), h === 'start'],
      ['V', align(v), v === 'start'],
      ['LineAlign', align(line), line === 'start'],
    ]);
  }

  /** A drawing step of a component's box (or content with no data) as a statement on `b`. */
  op(op: Op): string {
    switch (op.op) {
      case 'fill':
        return `b.Fill(${areaLiteral(op.area)}, ${this.style(op.style)})`;
      case 'gradient':
        return `b.Gradient(${areaLiteral(op.area)}, ${gradientLiteral(op.gradient)})`;
      case 'border': {
        const bd = op.border;
        const main = borderName(bd.main);
        const sides = bd.sides.map((s) => (sameChars(s, bd.main) ? 'nil' : `&${borderName(s)}`));
        const hide = bd.show.map((s) => String(!s));
        const style = this.style(bd.style);
        const lit = literal('Border', [
          ['Area', areaLiteral(bd.area), false],
          ['Style', style, style === 'Style{}'],
          ['Chars', main, false],
          ['Sides', `[4]*BorderSet{${sides.join(', ')}}`, sides.every((s) => s === 'nil')],
          ['Hide', `[4]bool{${hide.join(', ')}}`, bd.show.every(Boolean)],
          ['NoCorners', 'true', bd.corners],
          ['Title', goString(bd.title ?? ''), bd.title === undefined],
        ]);
        return `b.Border(${lit})`;
      }
      case 'dashed':
        return `b.Dashed(${areaLiteral(op.area)}, ${this.style(op.style)})`;
      case 'text':
        return `${this.lines(op.lines, op.h, op.v, op.line)}.Draw(b, ${areaLiteral(op.area)})`;
      case 'put':
        return `b.Put(${op.x}, ${op.y}, ${goString(op.text)}, ${this.style(op.style)}, ${areaLiteral(op.clip)})`;
    }
  }

  /** The Go type of a field holding `data` and its value, or undefined for content with no data. */
  field(data: Data): [string, string] | undefined {
    const inline = this.inline;
    this.inline = true;
    try {
      return this.fieldValue(data);
    } finally {
      this.inline = inline;
    }
  }

  private fieldValue(data: Data): [string, string] | undefined {
    const s = goString;
    switch (data.kind) {
      case 'text':
        return ['string', s(data.content)];
      case 'button': {
        const b = data.button;
        const num = b.number ?? '';
        return [
          'Button',
          literal('Button', [
            ['Label', s(b.label), b.label === ''],
            ['IconLeft', s(b.iconLeft), b.iconLeft === ''],
            ['IconRight', s(b.iconRight), b.iconRight === ''],
            ['Number', s(num), num === ''],
            ['Separated', 'true', !b.separated],
            ['Disabled', 'true', !b.disabled],
          ]),
        ];
      }
      case 'input': {
        const i = data.input;
        return [
          'Input',
          literal('Input', [
            ['Value', s(i.value), i.value === ''],
            ['Placeholder', s(i.placeholder), i.placeholder === ''],
          ]),
        ];
      }
      case 'select': {
        const sel = data.select;
        return [
          'Select',
          literal('Select', [
            ['Options', slice('string', sel.options.map(s)), sel.options.length === 0],
            ['Value', s(sel.value), sel.value === ''],
          ]),
        ];
      }
      case 'progress':
        return [
          'Progress',
          `Progress{Value: ${number(data.progress.value)}, Max: ${number(data.progress.max)}}`,
        ];
      case 'check': {
        const c = data.check;
        return [
          'Check',
          literal('Check', [
            ['Checked', 'true', !c.checked],
            ['Label', s(c.label), c.label === ''],
          ]),
        ];
      }
      case 'toggle': {
        const t = data.toggle;
        return [
          'Toggle',
          literal('Toggle', [
            ['On', 'true', !t.on],
            ['Label', s(t.label), t.label === ''],
          ]),
        ];
      }
      case 'table': {
        const t = data.table;
        const rows = t.rows.map((r) => `{${r.map(s).join(', ')}}`);
        return [
          'Table',
          `Table{Columns: ${slice('string', t.columns.map(s))}, Rows: ${slice('[]string', rows)}}`,
        ];
      }
      case 'tabs': {
        const t = data.tabs;
        const tabs = t.tabs.map((tab) =>
          elided(
            literal('Tab', [
              ['Label', s(tab.label), tab.label === ''],
              ['Icon', s(tab.icon), tab.icon === ''],
              ['Status', 'true', !tab.status],
              ['Hotkey', s(tab.hotkey), tab.hotkey === ''],
            ]),
            'Tab'
          )
        );
        return ['Tabs', `Tabs{Tabs: ${slice('Tab', tabs)}, Active: ${t.active}}`];
      }
      case 'menu': {
        const m = data.menu;
        const items = m.items.map((i) => elided(this.menuItem(i), 'MenuItem'));
        return ['Menu', `Menu{Items: ${slice('MenuItem', items)}, Selected: ${m.selected}}`];
      }
      case 'list': {
        const l = data.list;
        const items = l.items.map((i) =>
          elided(
            literal('ListItem', [
              ['Label', s(i.label), i.label === ''],
              ['Icon', s(i.icon), i.icon === ''],
              ['Hotkey', s(i.hotkey), i.hotkey === ''],
            ]),
            'ListItem'
          )
        );
        return ['List', `List{Items: ${slice('ListItem', items)}, Selected: ${l.selected}}`];
      }
      case 'breadcrumb': {
        const b = data.breadcrumb;
        const items = b.items.map((c) =>
          elided(
            literal('Crumb', [
              ['Label', s(c.label), c.label === ''],
              ['Icon', s(c.icon), c.icon === ''],
            ]),
            'Crumb'
          )
        );
        return [
          'Breadcrumb',
          literal('Breadcrumb', [
            ['Items', slice('Crumb', items), b.items.length === 0],
            ['Separator', s(b.separator), b.separator === ''],
          ]),
        ];
      }
      case 'tree': {
        const item = (i: kit.TreeItem): string => {
          const f = [`Label: ${goString(i.label)}`];
          if (i.children.length > 0) f.push(`Children: ${slice('TreeItem', i.children.map(item))}`);
          return `{${f.join(', ')}}`;
        };
        return ['Tree', `Tree{Items: ${slice('TreeItem', data.tree.items.map(item))}}`];
      }
      case 'fixed':
        return undefined;
    }
  }

  private menuItem(i: kit.MenuItem): string {
    const fields: [string, string, boolean][] = [
      ['Label', goString(i.label), i.label === ''],
      ['Icon', goString(i.icon), i.icon === ''],
      ['Hotkey', goString(i.hotkey), i.hotkey === ''],
      ['Separator', 'true', !i.separator],
    ];
    for (const [k, c] of [
      ['TextColor', i.textColor],
      ['SelectedTextColor', i.selectedTextColor],
      ['FillColor', i.fillColor],
      ['SelectedFillColor', i.selectedFillColor],
      ['FillTextColor', i.fillTextColor],
      ['SelectedFillTextColor', i.selectedFillTextColor],
    ] as const) {
      fields.push([k, this.color(c), c === undefined]);
    }
    return literal('MenuItem', fields);
  }

  /**
   * The kit call giving `data`'s lines from `field` (an expression such as
   * `d.Nav`) in `style` and `muted` (Go expressions).
   */
  call(data: Data, field: string, style: string, muted: string): string {
    switch (data.kind) {
      case 'text':
        return `TextLines(${field}, ${data.width}, ${align(data.align)}, ${style})`;
      case 'button':
      case 'input':
        return `${field}.Lines(${style})`;
      case 'select':
        return `${field}.Lines(${style}, ${muted})`;
      case 'progress':
        return `${field}.Lines(${data.width}, ${style})`;
      case 'check': {
        const look = data.look;
        const [open, close] = look.brackets ?? ['', ''];
        const fields: [string, string, boolean][] = [
          ['On', goString(look.on), look.on === ''],
          ['Off', goString(look.off), look.off === ''],
          ['Open', goString(open), open === ''],
          ['Close', goString(close), close === ''],
          ['OnColor', this.color(look.onColor), look.onColor === undefined],
          ['OffColor', this.color(look.offColor), look.offColor === undefined],
          ['LabelColor', this.color(look.labelColor), look.labelColor === undefined],
        ];
        return `${field}.Lines(${literal('CheckLook', fields)}, ${style})`;
      }
      case 'toggle':
        return `${field}.Lines(${style}, ${this.color(data.onColor)})`;
      case 'table':
        return `${field}.Lines(${data.width}, ${style}, ${muted})`;
      case 'tabs':
        return `${field}.Lines(${data.width}, ${align(data.justify)}, ${style})`;
      case 'menu': {
        const look = data.look;
        const menuStyle =
          look.style === 'filled' ? 'MenuFilled' : look.style === 'line' ? 'MenuLine' : 'MenuPlain';
        const lit = literal('MenuLook', [
          ['Row', 'true', !look.row],
          ['Style', menuStyle, look.style === 'plain'],
          ['Gap', String(look.gap), look.gap === 0],
          ['Justify', align(look.justify), look.justify === 'start'],
          ['Align', align(look.align), look.align === 'start'],
        ]);
        return `${field}.Lines(${lit}, ${data.width}, ${style}, ${muted})`;
      }
      case 'list':
        return `${field}.Lines(${align(data.h)}, ${align(data.v)}, ${style}, ${muted})`;
      case 'breadcrumb':
        return `${field}.Lines(${data.width}, ${style}, ${muted})`;
      case 'tree':
        return `${field}.Lines(${style})`;
      case 'fixed':
        throw new Error('fixed content is drawn from its steps');
    }
  }
}

/** The kit's name for a border style. */
function borderName(c: BorderChars): string {
  for (const [style, name] of [
    ['single', 'BorderSingle'],
    ['double', 'BorderDouble'],
    ['rounded', 'BorderRounded'],
    ['bold', 'BorderBold'],
    ['ascii', 'BorderASCII'],
    ['hidden', 'BorderHidden'],
  ]) {
    if (sameChars(borderChars(style), c)) return name;
  }
  const s = goString;
  return `BorderSet{${s(c.h)}, ${s(c.v)}, ${s(c.tl)}, ${s(c.tr)}, ${s(c.bl)}, ${s(c.br)}}`;
}

function gradientLiteral(g: Gradient): string {
  const stops = g.stops.map(
    ([at, [r, gr, b]]) => `{${number(at)}, Color{0x${hex2(r)}, 0x${hex2(gr)}, 0x${hex2(b)}}}`
  );
  return `Gradient{Angle: ${number(g.angle)}, Stops: ${slice('Stop', stops)}}`;
}
