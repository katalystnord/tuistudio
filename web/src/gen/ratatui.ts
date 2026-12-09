// Ratatui (Rust): the design as a module a program can work with (ratatui.rs
// in tuistudio-rs crates/gen, ported line for line so the output is the same).
//
// The module has a struct with one public field per component that has
// content (its text, items, rows, selected index, value), `Default` holding
// the design's values, and `impl Widget` drawing it. Boxes, borders and
// backgrounds are Ratatui's `Block`; each component's content is drawn by the
// kit (the Rust core's kit.rs, copied into the module) from its field, so a
// program changes what is shown by changing the fields. The few steps no
// widget matches (a border with different sides, a gradient, anything partly
// off the canvas) are written as the cells they produce.

import type { ComponentNode } from '../types';
import {
  ANSI_NAMES,
  Buffer,
  Exec,
  Modifier,
  Style,
  Theme,
  charWidth,
  symbolWidth,
  drawList,
  isPlain,
  lineWidth,
  offset,
  themeName,
  type Align,
  type Area,
  type Border,
  type Content,
  type Design,
  type Line,
  type Op,
  type RenderOptions,
} from '../core';
import { textWidth } from '../utils/layout/measure';
import * as rustKit from './rustKit';
import {
  commentText,
  hex2,
  isAlphanumeric,
  isAsciiDigit,
  isLowercase,
  isUppercase,
  pascal,
  rgbOf,
  rustString,
  uniqueWith,
} from './text';
import type { Formatter } from './format';

const sameStyle = (a: Style, b: Style) =>
  a.fg === b.fg &&
  a.bg === b.bg &&
  a.addModifier === b.addModifier &&
  a.subModifier === b.subModifier;
const isDefault = (s: Style) => sameStyle(s, Style.new());
const sameArea = (a: Area, b: Area) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** The Rust module for a design. `source` names the design file in the header. */
export function module(
  file: Design,
  opts: RenderOptions,
  source: string,
  format?: Formatter
): string {
  const [, drawn] = drawList(file, opts);
  const g = new Gen(Theme.named(themeName(file)), opts.width, opts.height);
  const nodes = new Map<string, ComponentNode>();
  index(file.tree, nodes);

  const names = new Set<string>();
  const variants = new Set<string>();
  for (const d of drawn) {
    const v = uniqueWith(names, snake(d.name), '_');
    const variant = uniqueWith(variants, partName(d.name), '');
    const node = nodes.get(d.id);
    let about = `${commentText(d.name)}: ${d.type}`;
    const handlers: [string, string][] = [];
    if (node) {
      for (const [event, h] of Object.entries(node.events ?? {})) {
        if (typeof h === 'string' && h !== '') {
          about += `, ${event} -> ${commentText(h)}`;
          handlers.push([event, h]);
        }
      }
    }
    g.components.push({ variant, area: d.area, handlers, about });
    g.body += `\n    // ${about}\n`;
    const a = d.area;
    if (!g.inside(a)) {
      g.body += `    // Partly off the ${g.width}x${g.height} canvas: drawn cell by cell.\n`;
    }
    // The component's own box gets a name when something is drawn in it.
    const before = g.body;
    g.body = '';
    for (const op of d.ops.slice(0, d.frame)) g.op(op, a, v);
    const c = d.content && rustKit.part(d.content.data) !== undefined ? d.content : undefined;
    if (c) {
      g.content(c, v, about, variant);
    } else {
      for (const op of d.ops.slice(d.frame)) g.op(op, a, v);
    }
    const ops = g.body;
    g.body = before;
    if (ops.includes(`render(${v}, buf)`)) {
      g.body += `    let ${v} = at(area, ${a.x}, ${a.y}, ${a.w}, ${a.h});\n`;
    }
    g.body += ops;
  }
  const code = g.finish(file, opts, source);
  return format ? format('rust', code) : code;
}

function index(n: ComponentNode, out: Map<string, ComponentNode>): void {
  out.set(n.id, n);
  for (const c of n.children ?? []) index(c, out);
}

const KEYWORDS = new Set([
  'as', 'break', 'const', 'continue', 'crate', 'else', 'enum', 'extern', 'false', 'fn', 'for',
  'if', 'impl', 'in', 'let', 'loop', 'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return',
  'self', 'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where',
  'while', 'async', 'await', 'dyn', 'abstract', 'become', 'box', 'do', 'final', 'macro',
  'override', 'priv', 'typeof', 'unsized', 'virtual', 'yield', 'try', 'gen', 'area', 'buf', 'at',
]); // prettier-ignore

/** A component name as a Rust variable name. */
export function snake(name: string): string {
  let s = '';
  let prevLower = false;
  for (const ch of name) {
    if (isAlphanumeric(ch)) {
      if (isUppercase(ch) && prevLower) s += '_';
      s += ch.toLowerCase();
      prevLower = isLowercase(ch) || isAsciiDigit(ch);
    } else {
      if (!s.endsWith('_') && s !== '') s += '_';
      prevLower = false;
    }
  }
  s = s.replace(/_+$/, '');
  if (s === '') s = 'component';
  if (isAsciiDigit(s[0])) s = `c_${s}`;
  return KEYWORDS.has(s) ? `${s}_` : s;
}

interface Component {
  variant: string;
  area: Area;
  handlers: [string, string][];
  about: string;
}

const UNSET = '\u{E000}';

class Gen {
  /** Theme colours used, by ANSI index: constant name and colour. */
  palette = new Map<number, [string, string]>();
  /** Names to import. */
  uses = new Set<string>();
  body = '';
  /** The struct's fields: name, type, value in the design, what it is. */
  fields: [string, string, string, string][] = [];
  /** The kit parts the content needs. */
  parts = new Set<string>();
  /** Every drawn component, in drawing order, for `Part`. */
  components: Component[] = [];
  /** Components with entries: the `Part` variant and the kit call finding the entry. */
  entries: [string, string][] = [];
  readonly theme: Theme;
  readonly width: number;
  readonly height: number;

  constructor(theme: Theme, width: number, height: number) {
    this.theme = theme;
    this.width = width;
    this.height = height;
  }

  inside(a: Area): boolean {
    return a.x >= 0 && a.y >= 0 && a.x + a.w <= this.width && a.y + a.h <= this.height;
  }

  rect(a: Area, own: Area, v: string): string {
    return sameArea(a, own) && this.inside(a) ? v : `at(area, ${a.x}, ${a.y}, ${a.w}, ${a.h})`;
  }

  color(c: string): string {
    const i = this.theme.ansiIndex(c);
    if (i !== undefined) {
      const name = constant(ANSI_NAMES[i]);
      this.palette.set(i, [name, c]);
      return `palette::${name}`;
    }
    const [r, g, b] = rgbOf(c);
    return `Color::Rgb(${r}, ${g}, ${b})`;
  }

  style(s: Style): string {
    this.uses.add('Style');
    let out = 'Style::new()';
    if (s.fg !== undefined) out += `.fg(${this.color(s.fg)})`;
    if (s.bg !== undefined) out += `.bg(${this.color(s.bg)})`;
    if (s.addModifier !== 0) {
      this.uses.add('Modifier');
      out += `.add_modifier(${modifiers(s.addModifier)})`;
    }
    if (s.subModifier !== 0) {
      this.uses.add('Modifier');
      out += `.remove_modifier(${modifiers(s.subModifier)})`;
    }
    return out;
  }

  /** A line of styled runs as a `Line` expression. */
  line(segs: Line): string {
    this.uses.add('Line');
    const kept = segs.filter(([t]) => t !== '');
    if (kept.length === 0) return 'Line::default()';
    if (kept.length === 1) {
      const [t, s] = kept[0];
      if (isDefault(s)) return `Line::raw(${rustString(t)})`;
      // A styled span, not `Line::styled`: a line's own style covers its
      // whole row, the blanks beside the text included.
      this.uses.add('Span');
      return `Line::from(Span::styled(${rustString(t)}, ${this.style(s)}))`;
    }
    this.uses.add('Span');
    const spans = kept.map(([t, s]) =>
      isDefault(s)
        ? `Span::raw(${rustString(t)})`
        : `Span::styled(${rustString(t)}, ${this.style(s)})`
    );
    return `Line::from(vec![${spans.join(', ')}])`;
  }

  /** Content with data: a field holding it, and the kit call drawing it. */
  content(c: Content, v: string, about: string, variant: string): void {
    const p = rustKit.part(c.data);
    if (p === undefined) return;
    this.parts.add(p);
    const style = this.style(c.style);
    const muted = this.style(c.muted);
    const lit = new rustKit.Literals((col) => this.color(col));
    const f = lit.field(c.data);
    if (!f) return;
    const [ty, value] = f;
    const call = lit.call(c.data, `&self.${v}`, style, muted);
    const a = c.area;
    const at = `kit::Area::new(${a.x}, ${a.y}, ${a.w}, ${a.h})`;
    this.body += `    ${call}.draw(buf, area, ${at});\n`;
    if (c.data.kind === 'list' || c.data.kind === 'menu' || c.data.kind === 'tabs') {
      this.entries.push([variant, `${call}.entry_at(${at}, x, y)`]);
    }
    this.fields.push([v, ty, value, about]);
  }

  op(op: Op, own: Area, v: string): void {
    switch (op.op) {
      case 'fill': {
        // Off the canvas nothing is drawn, so the part on it is the fill.
        const x0 = Math.max(op.area.x, 0);
        const y0 = Math.max(op.area.y, 0);
        const x1 = Math.min(op.area.x + op.area.w, this.width);
        const y1 = Math.min(op.area.y + op.area.h, this.height);
        if (x1 <= x0 || y1 <= y0) return;
        const area = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        this.uses.add('Clear');
        this.uses.add('Block');
        const r = this.rect(area, own, v);
        const st = this.style(op.style);
        this.body += `    Clear.render(${r}, buf);\n`;
        this.body += `    Block::new().style(${st}).render(${r}, buf);\n`;
        return;
      }
      case 'border': {
        const b = op.border;
        if (isPlain(b) && b.area.w >= 2 && b.area.h >= 2 && this.inside(b.area)) {
          return this.border(b, own, v);
        }
        return this.raster(op);
      }
      case 'dashed': {
        if (!this.inside(op.area)) return this.raster(op);
        this.uses.add('Block');
        this.uses.add('border');
        const r = this.rect(op.area, own, v);
        const st = this.style(op.style);
        this.body += `    Block::bordered().border_set(DASHED).border_style(${st}).render(${r}, buf);\n`;
        this.uses.add('DASHED');
        return;
      }
      case 'text':
        return this.text(op.lines, op.area, op.h, op.v, op.line, own, v);
      case 'put':
        return this.exact(op.x, op.y, [[op.text, op.style]], op.clip);
      default:
        return this.raster(op);
    }
  }

  border(b: Border, own: Area, v: string): void {
    this.uses.add('Block');
    const r = this.rect(b.area, own, v);
    let call = 'Block::bordered()';
    switch (b.main.tl) {
      case '┌':
        break;
      case '╭':
        this.uses.add('BorderType');
        call += '.border_type(BorderType::Rounded)';
        break;
      case '╔':
        this.uses.add('BorderType');
        call += '.border_type(BorderType::Double)';
        break;
      case '┏':
        this.uses.add('BorderType');
        call += '.border_type(BorderType::Thick)';
        break;
      default: {
        this.uses.add('border');
        const c = b.main;
        const s = rustString;
        call +=
          `.border_set(border::Set { top_left: ${s(c.tl)}, top_right: ${s(c.tr)}, ` +
          `bottom_left: ${s(c.bl)}, bottom_right: ${s(c.br)}, vertical_left: ${s(c.v)}, ` +
          `vertical_right: ${s(c.v)}, horizontal_top: ${s(c.h)}, horizontal_bottom: ${s(c.h)} })`;
      }
    }
    if (!isDefault(b.style)) call += `.border_style(${this.style(b.style)})`;
    // A Modal's title, centred in the top border: Ratatui centres it in the
    // same cell when it fits; otherwise it is drawn clipped, below.
    let late: string | undefined;
    if (b.title !== undefined) {
      const shown = ` ${b.title} `;
      const tw = textWidth(shown);
      const bold = b.style.withModifier(Modifier.BOLD);
      if (b.area.w - 4 >= 3 && tw <= b.area.w - 4) {
        const l = this.line([[shown, bold]]);
        call += `.title_top(${l}.centered())`;
      } else if (b.area.w - 4 >= 3) {
        late = shown;
      }
    }
    this.body += `    ${call}.render(${r}, buf);\n`;
    if (late !== undefined) {
      const a = b.area;
      const tx = a.x + 2 + offset('center', a.w - 4 - textWidth(late));
      const clip = { x: a.x + 1, y: a.y, w: a.w - 2, h: 1 };
      this.exact(tx, a.y, [[late, b.style.withModifier(Modifier.BOLD)]], clip);
    }
  }

  text(
    lines: Line[],
    area: Area,
    h: Align,
    v: Align,
    lineAlign: Align,
    own: Area,
    name: string
  ): void {
    if (area.w <= 0 || area.h <= 0) return;
    const widths = lines.map(lineWidth);
    const widest = widths.length ? Math.max(...widths) : 0;
    const blockW = Math.min(widest, area.w);
    const blockH = Math.min(lines.length, area.h);
    const bx = area.x + offset(h, area.w - blockW);
    const by = area.y + offset(v, area.h - blockH);
    const block = { x: bx, y: by, w: blockW, h: blockH };
    if (widest <= area.w && blockW > 0 && blockH > 0 && this.inside(block)) {
      const shown = lines.slice(0, blockH).map((l) => this.line(l));
      if (shown.length === 1) {
        // One line: aligned across its row of the area, which puts it in the
        // same cell as the core (both leave (free / 2) on the left).
        const row = { x: area.x, y: by, w: area.w, h: 1 };
        const r = this.rect(row, own, name);
        const align = h === 'center' ? '.centered()' : h === 'end' ? '.right_aligned()' : '';
        this.body += `    ${shown[0]}${align}.render(${r}, buf);\n`;
      } else {
        const r = this.rect(block, own, name);
        let align = '';
        if (lineAlign === 'center') {
          this.uses.add('Alignment');
          align = '.alignment(Alignment::Center)';
        } else if (lineAlign === 'end') {
          this.uses.add('Alignment');
          align = '.alignment(Alignment::Right)';
        }
        this.uses.add('Text');
        this.body += '    Text::from(vec![\n';
        for (const l of shown) this.body += `        ${l},\n`;
        this.body += `    ])${align}\n`;
        this.body += `    .render(${r}, buf);\n`;
      }
      return;
    }
    lines.slice(0, Math.max(blockH, 0)).forEach((l, i) => {
      const lx = bx + offset(lineAlign, blockW - widths[i]);
      this.exact(lx, by + i, l, area);
    });
  }

  /**
   * Text at a cell as the core's renderer places it: characters outside
   * `clip` or the canvas, or wide ones that do not fit whole, are left out.
   */
  exact(x: number, y: number, segs: Line, clip: Area): void {
    const cl = Math.max(clip.x, 0);
    const ct = Math.max(clip.y, 0);
    const cr = Math.min(clip.x + clip.w, this.width);
    const cb = Math.min(clip.y + clip.h, this.height);
    if (y < ct || y >= cb) return;
    let cx = x;
    let start: number | undefined;
    let width = 0;
    const kept: Line = [];
    for (const [text, style] of segs) {
      let run = '';
      for (const ch of text) {
        const w = charWidth(ch) ?? 0;
        if (w === 0) continue;
        if (cx >= cl && cx + w <= cr) {
          start ??= cx;
          run += ch;
          width += w;
        }
        cx += w;
      }
      if (run !== '') kept.push([run, style]);
    }
    if (start === undefined) return;
    const l = this.line(kept);
    this.body += `    ${l}.render(at(area, ${start}, ${y}, ${width}, 1), buf);\n`;
  }

  /** A step no widget draws the same: the cells it sets, row by row. */
  raster(op: Op): void {
    const buf = Buffer.empty({ x: 0, y: 0, width: this.width, height: this.height });
    for (const c of buf.content) c.setSymbol(UNSET);
    new Exec(buf).run(op);
    for (let y = 0; y < this.height; y++) {
      let x = 0;
      while (x < this.width) {
        if (buf.get(x, y).symbol === UNSET) {
          x += 1;
          continue;
        }
        const x0 = x;
        const segs: Line = [];
        while (x < this.width && buf.get(x, y).symbol !== UNSET) {
          const cell = buf.get(x, y);
          const sym = cell.symbol;
          const w = symbolWidth(sym);
          // Colours the step leaves alone stay unset, so it draws over what
          // is there as the core's renderer does.
          let st = Style.new().withModifier(cell.modifier);
          if (cell.fg !== undefined) st = st.withFg(cell.fg);
          if (cell.bg !== undefined) st = st.withBg(cell.bg);
          const last = segs[segs.length - 1];
          if (last && sameStyle(last[1], st)) last[0] += sym;
          else segs.push([sym, st]);
          x += w;
        }
        const l = this.line(segs);
        this.body += `    ${l}.render(at(area, ${x0}, ${y}, ${x - x0}, 1), buf);\n`;
      }
    }
  }

  finish(file: Design, opts: RenderOptions, source: string): string {
    let out = '';
    const w = (s = '') => {
      out += s + '\n';
    };
    const name = commentText(file.tree.name);
    w(
      `//! ${name}, generated by TUIStudio from \`${commentText(source)}\`. Do not edit: change the`
    );
    w(`//! design and run \`tuistudio generate ratatui ${commentText(source)}\` again.`);
    const ty = structName(name);
    w('//!');
    w(`//! [\`${ty}\`] holds what the design shows that a program changes: one field`);
    w('//! per component with content, `Default` being the design. Draw it with');
    w(`//! \`frame.render_widget(&${snake(ty)}, area)\`; [\`render\`] draws the design as it is.`);
    w(
      `//! Laid out at ${opts.width}x${opts.height} cells from the top-left of the area, clipped to it.`
    );
    if (this.parts.size > 0) {
      w('//!');
      w('//! The kit at the end needs `unicode-width = "0.2"` in Cargo.toml (Ratatui');
      w('//! already builds it).');
    }
    w('#![allow(dead_code)] // a program need not use every part of a design');
    w();

    const layout = ['Rect'];
    if (this.uses.has('Alignment')) layout.unshift('Alignment');
    w('use ratatui::buffer::Buffer;');
    w(`use ratatui::layout::${rustKit.group(layout)};`);
    const style: string[] = [];
    if (this.body.includes('Color::')) style.push('Color');
    for (const n of ['Modifier', 'Style']) if (this.uses.has(n)) style.push(n);
    if (style.length > 0) w(`use ratatui::style::${rustKit.group(style)};`);
    if (this.uses.has('border')) w('use ratatui::symbols::border;');
    const text = ['Line', 'Span', 'Text'].filter((n) => this.uses.has(n));
    if (text.length > 0) w(`use ratatui::text::${rustKit.group(text)};`);
    const widgets = ['Block', 'BorderType', 'Clear'].filter((n) => this.uses.has(n));
    widgets.push('Widget');
    w(`use ratatui::widgets::${rustKit.group(widgets)};`);
    w();

    w('/// The canvas size the design was laid out at.');
    w(`pub const WIDTH: u16 = ${opts.width};`);
    w(`pub const HEIGHT: u16 = ${opts.height};`);
    w();

    if (this.palette.size > 0) {
      w(`/// The colours of the design's theme (${themeName(file)}) that it uses.`);
      w('pub mod palette {');
      w('    use ratatui::style::Color;');
      w();
      for (const i of [...this.palette.keys()].sort((a, b) => a - b)) {
        const [n, c] = this.palette.get(i)!;
        const [r, g, b] = rgbOf(c);
        w(`    pub const ${n}: Color = Color::Rgb(0x${hex2(r)}, 0x${hex2(g)}, 0x${hex2(b)});`);
      }
      w('}');
      w();
    }
    if (this.uses.has('DASHED')) {
      w('/// The dashed outline of a Slot: the region the program draws itself.');
      w('const DASHED: border::Set = border::Set {');
      for (const [k, v] of [
        ['top_left', '┌'],
        ['top_right', '┐'],
        ['bottom_left', '└'],
        ['bottom_right', '┘'],
        ['vertical_left', '╎'],
        ['vertical_right', '╎'],
        ['horizontal_top', '╌'],
        ['horizontal_bottom', '╌'],
      ]) {
        w(`    ${k}: ${rustString(v)},`);
      }
      w('};');
      w();
    }

    w(`/// What ${name} shows that a program changes; \`Default\` is the design.`);
    w('#[derive(Clone, Debug, PartialEq)]');
    w(`pub struct ${ty} {`);
    for (const [field, t, , about] of this.fields) {
      w(`    /// ${about}`);
      w(`    pub ${field}: ${t},`);
    }
    w('}');
    w();
    w(`impl Default for ${ty} {`);
    w("    /// The design's values.");
    w('    fn default() -> Self {');
    w('        Self {');
    for (const [field, , value] of this.fields) w(`            ${field}: ${value},`);
    w('        }');
    w('    }');
    w('}');
    w();
    if (this.entries.length > 0) {
      w(`impl ${ty} {`);
      w('    /// The entry of a List, Menu or Tabs at cell (`x`, `y`) of the terminal,');
      w("    /// drawn at `area`: the component and the entry's index (into `items` or");
      w('    /// `tabs`), so a click can select it.');
      w('    pub fn entry_at(&self, area: Rect, x: u16, y: u16) -> Option<(Part, usize)> {');
      w('        let part = part_at(area, x, y)?;');
      w('        let (x, y) = (i32::from(x - area.x), i32::from(y - area.y));');
      w('        let entry = match part {');
      for (const [variant, call] of this.entries) w(`            Part::${variant} => ${call},`);
      w('            _ => None,');
      w('        };');
      w('        entry.map(|k| (part, k))');
      w('    }');
      w('}');
      w();
    }
    w(`impl Widget for &${ty} {`);
    w('    fn render(self, area: Rect, buf: &mut Buffer) {');
    const body = this.body.replace(/^\n+/, '');
    for (const line of rustKit.lines(body)) w(line === '' ? '' : `    ${line}`);
    w('    }');
    w('}');
    w();
    out += this.writeParts();
    w('/// Draw the design as it is in the editor into `area` of `buf`.');
    w('pub fn render(area: Rect, buf: &mut Buffer) {');
    w(`    ${ty}::default().render(area, buf);`);
    w('}');
    w();
    w('/// The cells at (x, y) to (x + w, y + h) of the design, inside `area`.');
    w('fn at(area: Rect, x: u16, y: u16, w: u16, h: u16) -> Rect {');
    w('    Rect::new(area.x.saturating_add(x), area.y.saturating_add(y), w, h).intersection(area)');
    w('}');
    if (this.parts.size > 0) {
      w();
      out += rustKit.module(this.parts);
    }
    return out;
  }

  /** `Part`: every component, where it is and its handlers; `part_at`, the topmost at a cell. */
  writeParts(): string {
    let out = '';
    const w = (s = '') => {
      out += s + '\n';
    };
    w("/// The design's components, to find what is at a cell (a click) and which");
    w('/// event handlers the design names for it.');
    w('#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]');
    w('pub enum Part {');
    for (const c of this.components) {
      w(`    /// ${c.about}`);
      w(`    ${c.variant},`);
    }
    w('}');
    w();
    w('impl Part {');
    w('    /// Every component, in drawing order (later ones are on top).');
    w(`    pub const ALL: [Part; ${this.components.length}] = [`);
    for (const c of this.components) w(`        Part::${c.variant},`);
    w('    ];');
    w();
    w('    /// Where the component is when the design is drawn at `area`.');
    w('    pub fn rect(self, area: Rect) -> Rect {');
    w('        let (x, y, w, h) = match self {');
    for (const c of this.components) {
      const a = c.area;
      // Off the design's top or left edge only the part on it counts.
      const x = Math.max(a.x, 0);
      const y = Math.max(a.y, 0);
      const pw = Math.max(a.x + a.w - x, 0);
      const ph = Math.max(a.y + a.h - y, 0);
      w(`            Part::${c.variant} => (${x}, ${y}, ${pw}, ${ph}),`);
    }
    w('        };');
    w('        at(area, x, y, w, h)');
    w('    }');
    w();
    w("    /// The design's event handlers for it: (event, handler name).");
    w("    pub fn handlers(self) -> &'static [(&'static str, &'static str)] {");
    w('        match self {');
    const none: string[] = [];
    for (const c of this.components) {
      if (c.handlers.length === 0) {
        none.push(`Part::${c.variant}`);
        continue;
      }
      const list = c.handlers.map(([e, h]) => `(${rustString(e)}, ${rustString(h)})`);
      w(`            Part::${c.variant} => &[${list.join(', ')}],`);
    }
    if (none.length > 0) w(`            ${none.join(' | ')} => &[],`);
    w('        }');
    w('    }');
    w('}');
    w();
    w('/// The topmost component at cell (`x`, `y`) of the terminal, with the');
    w('/// design drawn at `area`.');
    w('pub fn part_at(area: Rect, x: u16, y: u16) -> Option<Part> {');
    w('    let cell = ratatui::layout::Position::new(x, y);');
    w('    Part::ALL.into_iter().rev().find(|p| p.rect(area).contains(cell))');
    w('}');
    w();
    return out;
  }
}

/** A component's `Part` variant: its name in PascalCase. */
function partName(name: string): string {
  const n = pascal(name);
  return n === 'Self' ? 'SelfPart' : n;
}

const TAKEN = new Set([
  'Alignment', 'Block', 'BorderType', 'Buffer', 'Clear', 'Color', 'Default', 'Line', 'Modifier',
  'Rect', 'Self', 'Span', 'String', 'Style', 'Text', 'Vec', 'Widget',
]); // prettier-ignore

/** The design's struct name: its root's name in PascalCase, clear of the module's names. */
export function structName(root: string): string {
  const name = pascal(root);
  return TAKEN.has(name) ? `${name}View` : name;
}

function constant(name: string): string {
  return snake(name).toUpperCase();
}

const MODIFIER_NAMES: [number, string][] = [
  [Modifier.BOLD, 'BOLD'],
  [Modifier.DIM, 'DIM'],
  [Modifier.ITALIC, 'ITALIC'],
  [Modifier.UNDERLINED, 'UNDERLINED'],
  [Modifier.SLOW_BLINK, 'SLOW_BLINK'],
  [Modifier.RAPID_BLINK, 'RAPID_BLINK'],
  [Modifier.REVERSED, 'REVERSED'],
  [Modifier.HIDDEN, 'HIDDEN'],
  [Modifier.CROSSED_OUT, 'CROSSED_OUT'],
];

function modifiers(m: number): string {
  return MODIFIER_NAMES.filter(([f]) => (m & f) === f)
    .map(([, n]) => `Modifier::${n}`)
    .join(' | ');
}
