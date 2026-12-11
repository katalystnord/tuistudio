// The size a component wants on its own: what `auto` (or no size) means.

import type { ComponentNode } from '../../types';
import { textLines } from '../../core/kit';
import { textWidth } from './measure';
import {
  borderSides,
  cellsProp,
  hasBorder,
  horizontal,
  layoutNum,
  layoutStr,
  layoutType,
  paddingSides,
  propArray,
  propNum,
  propStr,
  propTruthy,
  vertical,
} from './node';

/** A Menu or List item: a plain string or an object. */
interface Item {
  label: string;
  icon: string;
  hotkey: string;
  separator: boolean;
}

export function item(v: unknown): Item {
  if (typeof v === 'string') return { label: v, icon: '', hotkey: '', separator: false };
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const s = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
    return {
      label: s('label'),
      icon: s('icon'),
      hotkey: s('hotkey'),
      separator: Boolean(o.separator),
    };
  }
  return { label: '', icon: '', hotkey: '', separator: false };
}

/** A tab's text as drawn: `icon label ● hotkey`. */
export function tabText(tab: unknown): string {
  if (typeof tab === 'string') return tab;
  if (tab && typeof tab === 'object') {
    const o = tab as Record<string, unknown>;
    const s = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
    const label = s('label') || 'Tab';
    const icon = s('icon') ? `${s('icon')} ` : '';
    const status = o.status ? ' ●' : '';
    const hotkey = s('hotkey') ? ` ${s('hotkey')}` : '';
    return `${icon}${label}${status}${hotkey}`;
  }
  return 'Tab';
}

/** The pieces of a Button's label. */
export function buttonParts(n: ComponentNode) {
  const icon = (enabled: string, key: string) =>
    propTruthy(n, enabled) ? (propStr(n, key) ?? '') : '';
  const number = propNum(n, 'number');
  return {
    label: propStr(n, 'label') || 'Button',
    iconLeft: icon('iconLeftEnabled', 'iconLeft'),
    iconRight: icon('iconRightEnabled', 'iconRight'),
    number: number === undefined ? undefined : String(number),
    separated: propTruthy(n, 'separated'),
  };
}

/** A Checkbox's or Radio's icons, brackets and label, as drawn. */
export function checkParts(n: ComponentNode) {
  const isBox = n.type === 'Checkbox';
  const icon = (key: string, dflt: string) => propStr(n, key) || dflt;
  return {
    on: isBox ? icon('checkedIcon', '✓') : icon('selectedIcon', '●'),
    off: isBox ? icon('uncheckedIcon', ' ') : icon('unselectedIcon', '○'),
    brackets:
      n.props?.showBrackets !== false
        ? ((isBox ? ['[', ']'] : ['(', ')']) as [string, string])
        : undefined,
    checked: propTruthy(n, 'checked'),
    label: propStr(n, 'label') || (isBox ? 'Checkbox' : 'Option'),
  };
}

/** A Toggle's label, as drawn. */
export const toggleLabel = (n: ComponentNode) => propStr(n, 'label') || 'Toggle';

const childW = (c: ComponentNode) => cellsProp(c, 'width') ?? autoWidth(c);
const childH = (c: ComponentNode) => cellsProp(c, 'height') ?? autoHeight(c);
const gapOf = (n: ComponentNode) => layoutNum(n, 'gap') ?? 0;
const max = (xs: number[], from = 0) => xs.reduce((m, x) => Math.max(m, x), from);
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/** The width a component wants when its width is `auto` or unset. */
export function autoWidth(n: ComponentNode): number {
  const pad2 = horizontal(paddingSides(n));
  const border = horizontal(borderSides(n));
  const type = layoutType(n);

  if (type === 'absolute') {
    const right = max(n.children.map((c) => (layoutNum(c, 'x') ?? 0) + childW(c)));
    return Math.max(right + pad2, 10) + border;
  }

  if (n.type === 'Menu' || n.type === 'List') {
    const items = propArray(n, 'items').map(item);
    const gap = gapOf(n);
    const direction = n.type === 'List' ? 'column' : layoutStr(n, 'direction');
    if (type === 'flexbox' && direction === 'row') {
      let total = pad2;
      items.forEach((it, k) => {
        const icon = it.icon ? textWidth(it.icon) + 1 : 0;
        const hotkey = it.hotkey ? textWidth(it.hotkey) + 1 : 0;
        total += icon + textWidth(it.label) + hotkey;
        if (k + 1 < items.length) total += it.separator ? gap * 2 + 1 : gap;
      });
      return total + border;
    }
    const widest = max(
      items.map((it) => {
        const icon = it.icon ? textWidth(it.icon) + 1 : 0;
        const hotkey = it.hotkey ? textWidth(it.hotkey) + 3 : 0;
        const prefix = n.type === 'Menu' ? 2 : 0;
        return prefix + icon + textWidth(it.label) + hotkey;
      })
    );
    return widest + pad2 + border;
  }

  if (n.type === 'Tabs') {
    // A leading rule cell, each tab's text plus its frame, six trailing cells.
    return 1 + sum(propArray(n, 'tabs').map((t) => textWidth(tabText(t)) + 4)) + 6;
  }

  if (n.children.length > 0 && (type === 'flexbox' || type === 'grid')) {
    if (type === 'flexbox') {
      const direction = layoutStr(n, 'direction');
      if (direction === 'row') {
        const gaps = gapOf(n) * (n.children.length - 1);
        return pad2 + sum(n.children.map(childW)) + gaps + border;
      }
      if (direction === 'column') return max(n.children.map(childW)) + pad2 + border;
    }
    return 20 + border;
  }

  switch (n.type) {
    case 'Button': {
      const b = buttonParts(n);
      const pad = layoutNum(n, 'padding') ?? 1;
      let w = textWidth(b.label) + pad * 2;
      if (b.iconLeft) {
        if (b.separated) {
          const left =
            b.number !== undefined
              ? textWidth(b.iconLeft) + textWidth(b.number) + 1
              : textWidth(b.iconLeft);
          w += left + 5;
        } else {
          w += textWidth(b.iconLeft) + 1;
        }
      }
      if (b.iconRight) w += textWidth(b.iconRight) + 1;
      return w + border;
    }
    // As wide as the line they draw: the icon, a space and the label.
    case 'Checkbox':
    case 'Radio': {
      const c = checkParts(n);
      const icon = c.checked ? c.on : c.off;
      const brackets = c.brackets ? 2 : 0;
      return brackets + textWidth(icon) + 1 + textWidth(c.label) + pad2 + border;
    }
    case 'Toggle':
      return 4 + 1 + textWidth(toggleLabel(n)) + pad2 + border;
    case 'Text': {
      const content = propStr(n, 'content') ?? '';
      return max(content.split('\n').map(textWidth), 1) + border;
    }
    default:
      return 20;
  }
}

/** The height a component wants when its height is `auto` or unset. */
export function autoHeight(n: ComponentNode): number {
  const pad2 = vertical(paddingSides(n));
  const border = vertical(borderSides(n));
  const type = layoutType(n);

  if (type === 'absolute') {
    const bottom = max(n.children.map((c) => (layoutNum(c, 'y') ?? 0) + childH(c)));
    return Math.max(bottom + pad2, 3) + border;
  }

  if (n.type === 'Menu' || n.type === 'List') {
    const items = propArray(n, 'items').map(item);
    const direction = n.type === 'List' ? 'column' : layoutStr(n, 'direction');
    if (type === 'flexbox' && direction === 'column') {
      let h = pad2 + items.length;
      if (items.length > 1) h += gapOf(n) * (items.length - 1);
      if (n.type === 'Menu') h += items.filter((it) => it.separator).length;
      return h + border;
    }
    return 1 + pad2 + border;
  }

  if (n.type === 'Tabs') return 3;

  if (n.children.length > 0 && (type === 'flexbox' || type === 'grid')) {
    if (type === 'flexbox') {
      const direction = layoutStr(n, 'direction');
      if (direction === 'column') {
        const gaps = gapOf(n) * (n.children.length - 1);
        return pad2 + sum(n.children.map(childH)) + gaps + border;
      }
      if (direction === 'row') return max(n.children.map(childH)) + pad2 + border;
    }
    return 10 + border;
  }

  switch (n.type) {
    case 'Button':
    case 'TextInput':
    case 'Checkbox':
    case 'Radio':
    case 'Toggle':
    case 'Select':
    case 'Spinner':
    case 'ProgressBar':
      return hasBorder(n) ? 3 : 1;
    case 'Text':
      return (propStr(n, 'content') ?? '').split('\n').length + border;
    case 'Breadcrumb':
      return 1;
    default:
      return 3;
  }
}

/** A component's height when it is `width` cells wide: a Text's wrapped lines. */
export function naturalHeight(n: ComponentNode, width: number): number {
  if (n.type === 'Text') {
    const frame = horizontal(borderSides(n)) + horizontal(paddingSides(n));
    const inner = Math.max(width - frame, 1);
    // The lines the renderer draws (core/kit.ts), so height and drawing agree.
    const lines = textLines(propStr(n, 'content') ?? '', Math.floor(inner)).length;
    return lines + vertical(borderSides(n)) + vertical(paddingSides(n));
  }
  return autoHeight(n);
}
