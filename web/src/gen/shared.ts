// What every generator starts from and the names they share: the design's
// drawing steps, its theme and components by id, what a component is as
// comment text, and how colours and styles are named in code.
//
// Each target names things its own language's way (`brightBlue`,
// `BRIGHT_BLUE`, `bright_blue`), so the naming takes the target's rules
// (`Naming`) and keeps the logic in one place.

import type { ComponentNode } from '../types';
import {
  ANSI_NAMES,
  Theme,
  drawList,
  themeName,
  type Design,
  type Drawn,
  type RenderOptions,
} from '../core';
import { compareLook, lookKey, plainLook, runs, sameLook, type Look, type Run } from './cells';
import { commentText, hex2, pascal, rgbOf } from './text';

/** A design ready to generate from, at one canvas size. */
export interface Prepared {
  design: Design;
  opts: RenderOptions;
  /** Every component's drawing steps, in drawing order. */
  drawn: Drawn[];
  theme: Theme;
  /** The design's components by id. */
  nodes: Map<string, ComponentNode>;
  /** Each drawn component's runs (cells.ts), worked out on first use. */
  readonly runs: Run[][];
}

export function prepare(design: Design, opts: RenderOptions): Prepared {
  const [, drawn] = drawList(design, opts);
  let all: Run[][] | undefined;
  return {
    design,
    opts,
    drawn,
    theme: Theme.named(themeName(design)),
    nodes: nodesById(design.tree),
    get runs() {
      return (all ??= runs(drawn, opts.width, opts.height));
    },
  };
}

/** Every component of `tree` by id. */
export function nodesById(tree: ComponentNode): Map<string, ComponentNode> {
  const out = new Map<string, ComponentNode>();
  const add = (n: ComponentNode) => {
    out.set(n.id, n);
    for (const c of n.children ?? []) add(c);
  };
  add(tree);
  return out;
}

/**
 * A drawn component as comment text, "name: Type, onClick -> save", and its
 * event handlers as (event, handler name).
 */
export function describe(d: Drawn, node: ComponentNode | undefined): [string, [string, string][]] {
  let text = `${commentText(d.name)}: ${d.type}`;
  const handlers: [string, string][] = [];
  for (const [event, h] of Object.entries(node?.events ?? {})) {
    if (typeof h === 'string' && h !== '') {
      text += `, ${event} -> ${commentText(h)}`;
      handlers.push([event, h]);
    }
  }
  return [text, handlers];
}

/** "brightBlue" as `brightBlue`, "my screen" as `myScreen`. */
export function camel(s: string): string {
  const p = pascal(s);
  const [first, ...rest] = p;
  return first === undefined ? p : first.toLowerCase() + rest.join('');
}

const CONTROL = /^\p{Cc}$/u;

/** A JavaScript string literal. */
export function jsString(s: string): string {
  let out = "'";
  for (const ch of s) {
    if (ch === "'") out += "\\'";
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (CONTROL.test(ch) || ch === ' ' || ch === ' ')
      out += `\\u${ch.codePointAt(0)!.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return out + "'";
}

/** Styles by look, kept in Rust's `BTreeMap<Look, String>` order. */
export class Styles {
  private readonly byKey = new Map<string, [Look, string]>();

  get(l: Look): string | undefined {
    return this.byKey.get(lookKey(l))?.[1];
  }

  set(l: Look, name: string): void {
    this.byKey.set(lookKey(l), [l, name]);
  }

  names(): string[] {
    return [...this.byKey.values()].map(([, n]) => n);
  }

  /** Every (look, name), in look order. */
  sorted(): [Look, string][] {
    return [...this.byKey.values()].sort((a, b) => compareLook(a[0], b[0]));
  }

  get size(): number {
    return this.byKey.size;
  }
}

type Flag = 'bold' | 'dim' | 'italic' | 'underline' | 'reverse' | 'strikethrough';

/** How a target names colours and styles. */
export interface Naming {
  /** A theme colour by its ANSI name ("brightBlue"). */
  ansi(name: string): string;
  /** Any other colour by its hex digits ("1e1e2e"). */
  rgb(hex: string): string;
  /** A background colour's part of a style name. */
  on(color: string): string;
  /** Each attribute's part of a style name, in this order. */
  flags: [Flag, string][];
  /** The parts as the style's name. */
  join(parts: string[]): string;
  /** `name` made unique with `k` (2, 3, ...): two colours can share a name. */
  again(name: string, k: number): string;
}

/**
 * Colour and style names for one generated file. `colors` and `styles` keep
 * what was named, for the declarations the file starts with.
 */
export class Names {
  readonly colors = new Map<string, string>();
  readonly styles = new Styles();

  constructor(
    private readonly theme: Theme,
    private readonly naming: Naming
  ) {}

  /** A colour's name: the theme's name for it, else its hex value. */
  color(c: string): string {
    const known = this.colors.get(c);
    if (known !== undefined) return known;
    const i = this.theme.ansiIndex(c);
    const [r, g, b] = rgbOf(c);
    const name =
      i !== undefined
        ? this.naming.ansi(ANSI_NAMES[i])
        : this.naming.rgb(hex2(r) + hex2(g) + hex2(b));
    this.colors.set(c, name);
    return name;
  }

  /** The name of the style for `look`, or undefined for the plain look. */
  style(look: Look): string | undefined {
    if (sameLook(look, plainLook())) return undefined;
    const known = this.styles.get(look);
    if (known !== undefined) return known;
    const parts: string[] = [];
    if (look.fg !== undefined) parts.push(this.color(look.fg));
    if (look.bg !== undefined) parts.push(this.naming.on(this.color(look.bg)));
    for (const [flag, word] of this.naming.flags) if (look[flag]) parts.push(word);
    const base = this.naming.join(parts);
    let unique = base;
    const taken = this.styles.names();
    for (let k = 2; taken.includes(unique); k++) unique = this.naming.again(base, k);
    this.styles.set(look, unique);
    return unique;
  }
}

/** Names as Go and TypeScript write them: `brightBlue`, `brightBlueOnBlackBoldStyle`. */
export function camelNaming(dim: string, reverse: string): Naming {
  return {
    ansi: camel,
    rgb: (hex) => `rgb${hex}`,
    on: (c) => `on${pascal(c)}`,
    flags: [
      ['bold', 'bold'],
      ['dim', dim],
      ['italic', 'italic'],
      ['underline', 'underline'],
      ['reverse', reverse],
      ['strikethrough', 'strike'],
    ],
    join: (parts) => parts.map((p, i) => (i === 0 ? p : pascal(p))).join('') + 'Style',
    again: (name, k) => `${name}${k}`,
  };
}
