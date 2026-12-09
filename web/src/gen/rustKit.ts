// The kit in generated Rust (rust_kit.rs in tuistudio-rs crates/gen): the
// parts of the Rust core's `kit.rs` a design uses, its components' data as
// Rust literals, and the kit calls that draw them. The kit's source is
// copied, not rewritten, so a Ratatui program draws content with the same
// code as the editor. `kits/rust/kit.rs` is tuistudio-rs crates/core/src/kit.rs
// as it is.

import type { Align, Color, Data, kit } from '../core';
import KIT_SOURCE from './kits/rust/kit.rs?raw';
import { isAlphanumeric, replaceAll, rustF64, rustString } from './text';

/** The kit part a kind of content needs (besides `base`). */
export function part(data: Data): string | undefined {
  return data.kind === 'fixed' ? undefined : data.kind;
}

/** Rust's `str::lines`: split on `\n`, a `\r` before it dropped, no last empty line. */
export function lines(s: string): string[] {
  if (s === '') return [];
  const out = s.split('\n');
  if (out[out.length - 1] === '') out.pop();
  return out.map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
}

/**
 * `pub mod kit { ... }` with the `base` part and `parts`, indented for a
 * module body; `ratatui_core::` becomes `ratatui::`.
 */
export function module(parts: Set<string>): string {
  let chosen = '';
  let keep = false;
  for (const line of lines(KIT_SOURCE)) {
    if (line.startsWith('// @part ')) {
      const name = line.slice('// @part '.length).split(':')[0].trim();
      keep = name === 'base' || parts.has(name);
      continue;
    }
    if (keep) chosen += line + '\n';
  }
  chosen = replaceAll(chosen, 'ratatui_core::', 'ratatui::');
  // Only the style types the chosen parts use.
  const body = lines(chosen)
    .filter((l) => !l.startsWith('use '))
    .join('\n');
  const styles = ['Color', 'Modifier', 'Style'].filter(
    (n) => body.includes(`${n}::`) || hasWord(body, n)
  );
  chosen = replaceAll(
    chosen,
    'use ratatui::style::{Color, Modifier, Style};',
    `use ratatui::style::${group(styles)};`
  );

  let out = '';
  out += '/// The TUIStudio kit: how each component draws its content from its data,\n';
  out += '/// the same code the editor draws with (`tuistudio_core::kit`, the parts this\n';
  out += '/// design uses). Positions are design cells from the top-left of the design.\n';
  out += 'pub mod kit {\n';
  for (const line of lines(chosen.trimEnd())) {
    out += line === '' ? '\n' : `    ${line}\n`;
  }
  out += '}\n';
  return out;
}

function hasWord(s: string, word: string): boolean {
  let i = s.indexOf(word);
  while (i >= 0) {
    const before = Array.from(s.slice(0, i)).pop();
    const after = Array.from(s.slice(i + word.length, i + word.length + 2))[0];
    const free = (c: string | undefined) => c === undefined || (!isAlphanumeric(c) && c !== '_');
    if (free(before) && free(after)) return true;
    i = s.indexOf(word, i + 1);
  }
  return false;
}

export function group(names: string[]): string {
  return names.length === 1 ? names[0] : `{${names.join(', ')}}`;
}

const string = (s: string) => `${rustString(s)}.into()`;
const number = (n: number) => rustF64(n);

export function align(a: Align): string {
  switch (a) {
    case 'start':
      return 'kit::Align::Start';
    case 'center':
      return 'kit::Align::Center';
    case 'end':
      return 'kit::Align::End';
  }
}

/**
 * A struct literal: the fields that differ from the type's default, then
 * `..Default::default()` if any were left out.
 */
function literal(ty: string, fields: [string, string, boolean][]): string {
  const set = fields.filter(([, , dflt]) => !dflt).map(([k, v]) => `${k}: ${v}`);
  const all = set.length < fields.length ? [...set, '..Default::default()'] : set;
  return all.length === 0 ? `${ty}::default()` : `${ty} { ${all.join(', ')} }`;
}

function list(items: string[]): string {
  return items.length === 0 ? 'Vec::new()' : `vec![${items.join(', ')}]`;
}

/**
 * Writes data as Rust; colours go through `color`, which names theme colours
 * by their palette constant.
 */
export class Literals {
  private readonly colorOf: (c: string) => string;

  constructor(color: (c: string) => string) {
    this.colorOf = color;
  }

  private color(c: Color): string {
    return c === undefined ? 'None' : `Some(${this.colorOf(c)})`;
  }

  /** The field's type and its value in the design, or undefined for content with no data. */
  field(data: Data): [string, string] | undefined {
    switch (data.kind) {
      case 'text':
        return ['String', string(data.content)];
      case 'button':
        return ['kit::Button', this.button(data.button)];
      case 'input': {
        const i = data.input;
        return [
          'kit::Input',
          literal('kit::Input', [
            ['value', string(i.value), i.value === ''],
            ['placeholder', string(i.placeholder), i.placeholder === ''],
          ]),
        ];
      }
      case 'select': {
        const s = data.select;
        return [
          'kit::Select',
          literal('kit::Select', [
            ['options', list(s.options.map(string)), s.options.length === 0],
            ['value', string(s.value), s.value === ''],
          ]),
        ];
      }
      case 'progress': {
        const p = data.progress;
        return [
          'kit::Progress',
          `kit::Progress { value: ${number(p.value)}, max: ${number(p.max)} }`,
        ];
      }
      case 'check': {
        const c = data.check;
        return [
          'kit::Check',
          literal('kit::Check', [
            ['checked', String(c.checked), !c.checked],
            ['label', string(c.label), c.label === ''],
          ]),
        ];
      }
      case 'toggle': {
        const t = data.toggle;
        return [
          'kit::Toggle',
          literal('kit::Toggle', [
            ['on', String(t.on), !t.on],
            ['label', string(t.label), t.label === ''],
          ]),
        ];
      }
      case 'table': {
        const t = data.table;
        const rows = t.rows.map((r) => list(r.map(string)));
        return [
          'kit::Table',
          `kit::Table { columns: ${list(t.columns.map(string))}, rows: ${list(rows)} }`,
        ];
      }
      case 'tabs': {
        const t = data.tabs;
        const tabs = t.tabs.map((tab) =>
          literal('kit::Tab', [
            ['label', string(tab.label), tab.label === ''],
            ['icon', string(tab.icon), tab.icon === ''],
            ['status', String(tab.status), !tab.status],
            ['hotkey', string(tab.hotkey), tab.hotkey === ''],
          ])
        );
        return ['kit::Tabs', `kit::Tabs { tabs: ${list(tabs)}, active: ${t.active} }`];
      }
      case 'menu': {
        const m = data.menu;
        const items = m.items.map((i) => this.menuItem(i));
        return ['kit::Menu', `kit::Menu { items: ${list(items)}, selected: ${m.selected} }`];
      }
      case 'list': {
        const l = data.list;
        const items = l.items.map((i) =>
          literal('kit::ListItem', [
            ['label', string(i.label), i.label === ''],
            ['icon', string(i.icon), i.icon === ''],
            ['hotkey', string(i.hotkey), i.hotkey === ''],
          ])
        );
        return ['kit::List', `kit::List { items: ${list(items)}, selected: ${l.selected} }`];
      }
      case 'breadcrumb': {
        const b = data.breadcrumb;
        const items = b.items.map((c) =>
          literal('kit::Crumb', [
            ['label', string(c.label), c.label === ''],
            ['icon', string(c.icon), c.icon === ''],
          ])
        );
        return [
          'kit::Breadcrumb',
          literal('kit::Breadcrumb', [
            ['items', list(items), b.items.length === 0],
            ['separator', string(b.separator), b.separator === ''],
          ]),
        ];
      }
      case 'tree': {
        const item = (i: kit.TreeItem): string =>
          i.children.length === 0
            ? `kit::TreeItem { label: ${string(i.label)}, children: Vec::new() }`
            : `kit::TreeItem { label: ${string(i.label)}, children: ${list(i.children.map(item))} }`;
        return ['kit::Tree', `kit::Tree { items: ${list(data.tree.items.map(item))} }`];
      }
      case 'fixed':
        return undefined;
    }
  }

  private button(b: kit.Button): string {
    const num = b.number !== undefined ? `Some(${string(b.number)})` : 'None';
    return literal('kit::Button', [
      ['label', string(b.label), b.label === ''],
      ['icon_left', string(b.iconLeft), b.iconLeft === ''],
      ['icon_right', string(b.iconRight), b.iconRight === ''],
      ['number', num, b.number === undefined],
      ['separated', String(b.separated), !b.separated],
      ['disabled', String(b.disabled), !b.disabled],
    ]);
  }

  private menuItem(i: kit.MenuItem): string {
    const fields: [string, string, boolean][] = [
      ['label', string(i.label), i.label === ''],
      ['icon', string(i.icon), i.icon === ''],
      ['hotkey', string(i.hotkey), i.hotkey === ''],
      ['separator', String(i.separator), !i.separator],
    ];
    for (const [k, c] of [
      ['text_color', i.textColor],
      ['selected_text_color', i.selectedTextColor],
      ['fill_color', i.fillColor],
      ['selected_fill_color', i.selectedFillColor],
      ['fill_text_color', i.fillTextColor],
      ['selected_fill_text_color', i.selectedFillTextColor],
    ] as const) {
      fields.push([k, this.color(c), c === undefined]);
    }
    return literal('kit::MenuItem', fields);
  }

  /**
   * The kit call drawing `data` from `field` (an expression such as
   * `&self.nav`) in `style` (and `muted`, Rust expressions).
   */
  call(data: Data, field: string, style: string, muted: string): string {
    switch (data.kind) {
      case 'text':
        return `kit::text(${field}, ${data.width}, ${align(data.align)}, ${style})`;
      case 'button':
        return `kit::button(${field}, ${style})`;
      case 'input':
        return `kit::input(${field}, ${style})`;
      case 'select':
        return `kit::select(${field}, ${style}, ${muted})`;
      case 'progress':
        return `kit::progress(${field}, ${data.width}, ${style})`;
      case 'check': {
        const look = data.look;
        const brackets = look.brackets
          ? `Some((${string(look.brackets[0])}, ${string(look.brackets[1])}))`
          : 'None';
        const lit = literal('kit::CheckLook', [
          ['on', string(look.on), look.on === ''],
          ['off', string(look.off), look.off === ''],
          ['brackets', brackets, look.brackets === undefined],
          ['on_color', this.color(look.onColor), look.onColor === undefined],
          ['off_color', this.color(look.offColor), look.offColor === undefined],
          ['label_color', this.color(look.labelColor), look.labelColor === undefined],
        ]);
        return `kit::check(${field}, &${lit}, ${style})`;
      }
      case 'toggle':
        return `kit::toggle(${field}, ${style}, ${this.color(data.onColor)})`;
      case 'table':
        return `kit::table(${field}, ${data.width}, ${style}, ${muted})`;
      case 'tabs':
        return `kit::tabs(${field}, ${data.width}, ${align(data.justify)}, ${style})`;
      case 'menu': {
        const look = data.look;
        const menuStyle =
          look.style === 'filled'
            ? 'kit::MenuStyle::Filled'
            : look.style === 'line'
              ? 'kit::MenuStyle::Line'
              : 'kit::MenuStyle::Plain';
        const lit = literal('kit::MenuLook', [
          ['row', String(look.row), !look.row],
          ['style', menuStyle, look.style === 'plain'],
          ['gap', String(look.gap), look.gap === 0],
          ['justify', align(look.justify), look.justify === 'start'],
          ['align', align(look.align), look.align === 'start'],
        ]);
        return `kit::menu(${field}, &${lit}, ${data.width}, ${style}, ${muted})`;
      }
      case 'list':
        return `kit::list(${field}, ${align(data.h)}, ${align(data.v)}, ${style}, ${muted})`;
      case 'breadcrumb':
        return `kit::breadcrumb(${field}, ${data.width}, ${style}, ${muted})`;
      case 'tree':
        return `kit::tree(${field}, ${style})`;
      case 'fixed':
        throw new Error('fixed content is drawn from its steps');
    }
  }
}
