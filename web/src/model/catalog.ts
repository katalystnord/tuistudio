// The component catalogue: every component type a `.tui` v1 design can use,
// what each one's props mean, and the defaults a new one starts with.
//
// Ported from the Rust rewrite (tuistudio-rs, crates/core/src/catalog.rs).
// Names, descriptions, categories and defaults come from COMPONENT_LIBRARY and
// the container rule from canHaveChildren, so they cannot drift apart; this
// file adds only what those lack: the shape of every prop, layout and style
// value, which keys are allowed, and the event names. The JSON Schema and
// `lint` both read this one table.

import { COMPONENT_LIBRARY, canHaveChildren } from '../constants/components';
import { ANSI_NAMES as CORE_ANSI_NAMES, themeNames } from '../core/theme';
import type { ComponentType } from '../types';

type Json = Record<string, unknown>;

/** The shape a prop, layout or style value takes. */
export type Kind =
  | { kind: 'text' }
  | { kind: 'number' }
  /** A whole number of 0 or more (an index or a count). */
  | { kind: 'integer' }
  | { kind: 'bool' }
  /** A number of cells, "fill" or "auto". */
  | { kind: 'size' }
  /** #rgb, #rrggbb, one of the 16 ANSI names, or "" for none. */
  | { kind: 'color' }
  /** One of the built-in theme names. */
  | { kind: 'theme' }
  | { kind: 'enum'; values: readonly string[] }
  /** An array of strings. */
  | { kind: 'strings' }
  /** Table rows: an array of arrays of cells (strings or numbers). */
  | { kind: 'rows' }
  /** List and Menu entries: a string or { label, icon, hotkey, ... }. */
  | { kind: 'items' }
  /** Tabs: { label, icon, status, hotkey }. */
  | { kind: 'tabs' }
  /** Breadcrumb parts: a string or { label, icon }. */
  | { kind: 'crumbs' }
  /** Tree entries: { label, icon, expanded, children: [...] }, nested. */
  | { kind: 'treeItems' }
  /** A number, or { top, right, bottom, left }. */
  | { kind: 'sides' }
  /** { type: "linear", angle, stops: [{ color, position }] }. */
  | { kind: 'gradient' };

const k = <K extends Kind['kind']>(kind: K) => ({ kind }) as Extract<Kind, { kind: K }>;
const oneOf = (...values: string[]): Kind => ({ kind: 'enum', values });

/** One named value of a component: a prop, a layout field or a style field. */
export interface Field {
  key: string;
  kind: Kind;
  doc: string;
}

const f = (key: string, kind: Kind, doc: string): Field => ({ key, kind, doc });

/** The starting props, layout, style and events of a new component. */
export interface Defaults {
  props: Json;
  layout: Json;
  style: Json;
  events: Json;
}

/** One component type. */
export interface Component {
  /** The `type` in the file, e.g. TextInput. */
  type: ComponentType;
  /** The name the editor shows, e.g. Text Input. */
  title: string;
  description: string;
  category: string;
  /** Whether it may have children (canHaveChildren). */
  container: boolean;
  /** Props specific to this type; COMMON_PROPS apply to every type. */
  props: readonly Field[];
  /** This type's own props followed by the common ones. */
  allProps: readonly Field[];
  /** What a new one starts with, as it is saved (COMPONENT_LIBRARY through JSON). */
  defaults: Defaults;
}

/** The keys of a `.tui` file, of its `meta` and of a component, in the order they are written. */
export const TOP_KEYS = ['version', 'meta', 'tree'] as const;
export const META_KEYS = ['name', 'theme', 'savedAt'] as const;
export const NODE_KEYS = [
  'id',
  'type',
  'name',
  'props',
  'layout',
  'style',
  'events',
  'children',
  'locked',
  'hidden',
  'collapsed',
] as const;

/** The 16 ANSI colour names a design may use instead of hex. */
export const ANSI_NAMES: readonly string[] = CORE_ANSI_NAMES;

/** The built-in theme names. */
export const THEME_LIST: readonly string[] = themeNames();

/** Props every component may have. */
export const COMMON_PROPS: readonly Field[] = [
  f('width', k('size'), 'Width in cells, "fill" or "auto"'),
  f('height', k('size'), 'Height in cells, "fill" or "auto"'),
  f('minWidth', k('number'), 'Minimum width in cells'),
  f('maxWidth', k('number'), 'Maximum width in cells'),
  f('minHeight', k('number'), 'Minimum height in cells'),
  f('maxHeight', k('number'), 'Maximum height in cells'),
];

const BORDER_STYLES = ['single', 'double', 'rounded', 'bold', 'hidden'];

/** The `layout` object of every component. */
export const LAYOUT_FIELDS: readonly Field[] = [
  f('type', oneOf('flexbox', 'grid', 'absolute', 'none'), 'How children are placed'),
  f('direction', oneOf('row', 'column'), 'Flexbox: main axis'),
  f(
    'justify',
    oneOf('start', 'center', 'end', 'space-between', 'space-around'),
    'Flexbox: placement along the main axis'
  ),
  f('align', oneOf('start', 'center', 'end', 'stretch'), 'Flexbox: placement across it'),
  f('gap', k('number'), 'Flexbox: cells between children'),
  f('wrap', k('bool'), 'Flexbox: wrap children onto more lines'),
  f('columns', k('integer'), 'Grid: number of columns'),
  f('rows', k('integer'), 'Grid: number of rows'),
  f('columnGap', k('number'), 'Grid: cells between columns'),
  f('rowGap', k('number'), 'Grid: cells between rows'),
  f('x', k('number'), 'Absolute: column, relative to the parent'),
  f('y', k('number'), 'Absolute: row, relative to the parent'),
  f('padding', k('sides'), 'Cells inside the edge (v1 layout honours only a single number)'),
  f('margin', k('sides'), 'Cells outside the edge'),
];

/** The `style` object of every component. */
export const STYLE_FIELDS: readonly Field[] = [
  f('border', k('bool'), 'Draw a border'),
  f('borderStyle', oneOf(...BORDER_STYLES), 'Line style of the border'),
  f('borderColor', k('color'), 'Border colour'),
  f('borderTop', k('bool'), 'Draw the top side (default true)'),
  f('borderRight', k('bool'), 'Draw the right side (default true)'),
  f('borderBottom', k('bool'), 'Draw the bottom side (default true)'),
  f('borderLeft', k('bool'), 'Draw the left side (default true)'),
  f('borderTopStyle', oneOf(...BORDER_STYLES), 'Line style of the top side'),
  f('borderRightStyle', oneOf(...BORDER_STYLES), 'Line style of the right side'),
  f('borderBottomStyle', oneOf(...BORDER_STYLES), 'Line style of the bottom side'),
  f('borderLeftStyle', oneOf(...BORDER_STYLES), 'Line style of the left side'),
  f('borderCorners', k('bool'), 'false draws straight lines where the corners would be'),
  f('color', k('color'), 'Text colour'),
  f('backgroundColor', k('color'), 'Background colour'),
  f('backgroundGradient', k('gradient'), 'Background gradient, drawn instead of the colour'),
  f('checkedColor', k('color'), 'Checkbox: colour of the checked mark'),
  f('uncheckedColor', k('color'), 'Checkbox: colour of the unchecked mark'),
  f('selectedColor', k('color'), 'Radio: colour of the selected mark'),
  f('unselectedColor', k('color'), 'Radio: colour of the unselected mark'),
  f('labelColor', k('color'), 'Checkbox, Radio: label colour'),
  f('bold', k('bool'), 'Bold text'),
  f('italic', k('bool'), 'Italic text'),
  f('underline', k('bool'), 'Underlined text'),
  f('strikethrough', k('bool'), 'Struck-through text'),
  f('opacity', k('number'), '0 to 1'),
  f('shadow', k('bool'), 'Drop shadow'),
];

/**
 * Event names the editor offers. A design may use other names too; every
 * event's value is the name of the handler function the program provides.
 */
export const EVENTS: readonly string[] = [
  'onFocus',
  'onBlur',
  'onClick',
  'onSubmit',
  'onChange',
  'onKeyPress',
  'onSelect',
];

/** Keys a List or Menu entry object may have. */
export const ITEM_KEYS: readonly string[] = [
  'label',
  'icon',
  'hotkey',
  'separator',
  'textColor',
  'selectedTextColor',
  'fillColor',
  'fillTextColor',
  'selectedFillColor',
  'selectedFillTextColor',
];

const LABEL = f('label', k('text'), 'Label text');
const CHECKED = f('checked', k('bool'), 'Whether it is on');
const SHOW_BRACKETS = f('showBrackets', k('bool'), 'Draw the mark in brackets (default true)');
const SELECTED_INDEX = f('selectedIndex', k('integer'), 'Index of the highlighted item');

/** The props each type edits, beyond COMMON_PROPS (from the property panel). */
const PROPS: Record<ComponentType, readonly Field[]> = {
  Screen: [f('theme', k('theme'), 'Colour theme')],
  Box: [],
  Grid: [],
  Spacer: [],
  TextInput: [
    f('placeholder', k('text'), 'Shown while the value is empty'),
    f('value', k('text'), 'Current text'),
  ],
  Button: [
    LABEL,
    f('disabled', k('bool'), 'Drawn dimmed, not clickable'),
    f('iconLeft', k('text'), 'Icon or key shown left of the label, e.g. ^A'),
    f('iconLeftEnabled', k('bool'), 'Show iconLeft'),
    f('iconRight', k('text'), 'Icon shown right of the label'),
    f('iconRightEnabled', k('bool'), 'Show iconRight'),
    f('number', k('number'), 'Number shown with the left icon'),
    f('separated', k('bool'), 'Divider between icon and label'),
  ],
  Checkbox: [
    LABEL,
    CHECKED,
    f('checkedIcon', k('text'), 'Mark when checked'),
    f('uncheckedIcon', k('text'), 'Mark when unchecked'),
    SHOW_BRACKETS,
  ],
  Radio: [
    LABEL,
    CHECKED,
    f('selectedIcon', k('text'), 'Mark when selected'),
    f('unselectedIcon', k('text'), 'Mark when not selected'),
    SHOW_BRACKETS,
  ],
  Select: [f('options', k('strings'), 'The choices'), f('value', k('text'), 'The chosen option')],
  Toggle: [LABEL, CHECKED],
  Text: [
    f('content', k('text'), 'The text; \\n starts a new line'),
    f('wrap', k('bool'), 'Wrap long lines'),
    f('align', oneOf('left', 'center', 'right'), 'Horizontal alignment'),
  ],
  Spinner: [],
  ProgressBar: [
    f('value', k('number'), 'Current progress'),
    f('max', k('number'), 'Value at 100%'),
  ],
  Table: [f('columns', k('strings'), 'Column headings'), f('rows', k('rows'), 'Rows of cells')],
  List: [f('items', k('items'), 'The entries'), SELECTED_INDEX],
  Tree: [f('items', k('treeItems'), 'The top-level entries')],
  Menu: [
    f('menuStyle', oneOf('plain', 'line', 'filled'), 'How the selected item is drawn'),
    f('items', k('items'), 'The entries'),
    SELECTED_INDEX,
  ],
  Tabs: [f('tabs', k('tabs'), 'The tabs'), f('activeTab', k('integer'), 'Index of the open tab')],
  Breadcrumb: [
    f('items', k('crumbs'), 'The path, outermost first'),
    f('separator', k('text'), 'Between parts'),
  ],
  Modal: [f('title', k('text'), 'Shown in the top border')],
  Slot: [],
};

/** A JSON copy: what the editor would save (drops keys whose value is undefined). */
const asSaved = (v: unknown): Json => (v === undefined ? {} : JSON.parse(JSON.stringify(v)));

/** All component types, in the editor's palette order (COMPONENT_LIBRARY's). */
export const COMPONENTS: readonly Component[] = Object.values(COMPONENT_LIBRARY).map((def) => ({
  type: def.type,
  title: def.name,
  description: def.description,
  category: def.category,
  container: canHaveChildren(def.type),
  props: PROPS[def.type],
  allProps: [...PROPS[def.type], ...COMMON_PROPS],
  defaults: {
    props: asSaved(def.defaultProps),
    layout: asSaved(def.defaultLayout),
    style: asSaved(def.defaultStyle),
    events: asSaved(def.defaultEvents),
  },
}));

/** The catalogue entry for a type, if it is one of them. */
export function component(type: string): Component | undefined {
  return COMPONENTS.find((c) => c.type === type);
}
