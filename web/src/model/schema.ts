// JSON Schema (draft 2020-12) for `.tui` v1 files, generated from the catalogue.
//
// Ported from the Rust rewrite (tuistudio-rs, crates/core/src/schema.rs); the
// committed copy is schema/tui-v1.schema.json at the repository root.
//
// The schema describes what to *write*: it is strict (unknown props, layout or
// style keys and unknown component types are errors) so that an agent or a
// person editing a design by hand finds typos at once. Loading stays lenient
// and keeps whatever a file holds; `lint` reports the same problems as the
// schema, with paths a person can act on.

import {
  ANSI_NAMES,
  COMPONENTS,
  EVENTS,
  LAYOUT_FIELDS,
  META_KEYS,
  NODE_KEYS,
  STYLE_FIELDS,
  THEME_LIST,
  TOP_KEYS,
  type Field,
  type Kind,
} from './catalog';

type Json = Record<string, unknown>;

/** `schemas` in the order of `keys`; the Record type makes them one set. */
const inOrder = <K extends string>(keys: readonly K[], schemas: Record<K, Json>): Json =>
  Object.fromEntries(keys.map((k) => [k, schemas[k]]));

/** Identifies the schema; not a URL to fetch. */
export const SCHEMA_ID = 'urn:tuistudio:tui:v1';

/** What an event handler name must look like: an identifier in Rust, Go, Python, TypeScript and C alike. */
export const HANDLER_PATTERN = '^[A-Za-z_][A-Za-z0-9_]*$';

const ref = (name: string): Json => ({ $ref: `#/$defs/${name}` });

/** The schema as a JSON object (a fresh copy on every call). */
export function schema(): Json {
  const defs: Json = {
    node: nodeDef(),
    layout: objectOf(LAYOUT_FIELDS, 'How this component places its children'),
    style: objectOf(STYLE_FIELDS, 'Colours, borders and text attributes'),
    events: eventsDef(),
  };
  for (const c of COMPONENTS) defs[`props.${c.type}`] = objectOf(c.allProps, c.description);
  defs.color = {
    description:
      'Hex (#rgb or #rrggbb), an ANSI colour name resolved through the theme, or empty for none',
    oneOf: [
      { type: 'string', pattern: '^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$' },
      { enum: [...ANSI_NAMES] },
      { const: '' },
    ],
  };
  defs.handler = {
    type: 'string',
    pattern: HANDLER_PATTERN,
    description:
      'Name of the function the program provides; an identifier in every target language',
  };
  defs.size = {
    description: 'Cells, "fill" (take the space left) or "auto" (fit the content)',
    oneOf: [{ type: 'number', minimum: 0 }, { enum: ['fill', 'auto'] }],
  };
  defs.sides = {
    oneOf: [
      { type: 'number', minimum: 0 },
      {
        type: 'object',
        properties: {
          top: { type: 'number' },
          right: { type: 'number' },
          bottom: { type: 'number' },
          left: { type: 'number' },
        },
        required: ['top', 'right', 'bottom', 'left'],
        additionalProperties: false,
      },
    ],
  };
  defs.gradient = {
    type: 'object',
    properties: {
      type: { const: 'linear' },
      angle: { type: 'number', description: 'Degrees: 0 top to bottom, 90 left to right' },
      stops: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            color: ref('color'),
            position: { type: 'number', minimum: 0, maximum: 100 },
          },
          required: ['color', 'position'],
          additionalProperties: false,
        },
      },
    },
    required: ['type', 'angle', 'stops'],
    additionalProperties: false,
  };
  defs.item = {
    description:
      'A List or Menu entry: its label, or an object. Menus also draw separator and the colours.',
    oneOf: [
      { type: 'string' },
      {
        type: 'object',
        properties: {
          label: { type: 'string' },
          icon: { type: 'string' },
          hotkey: { type: 'string' },
          separator: { type: 'boolean', description: 'Menu: a rule after this item' },
          textColor: ref('color'),
          selectedTextColor: ref('color'),
          fillColor: { ...ref('color'), description: 'Menu, filled style: background' },
          fillTextColor: ref('color'),
          selectedFillColor: ref('color'),
          selectedFillTextColor: ref('color'),
        },
        required: ['label'],
        additionalProperties: false,
      },
    ],
  };
  defs.tab = {
    type: 'object',
    properties: {
      label: { type: 'string' },
      icon: { type: 'string' },
      status: { type: 'boolean', description: 'Show a status dot after the label' },
      hotkey: { type: 'string' },
    },
    required: ['label'],
    additionalProperties: false,
  };
  defs.crumb = {
    oneOf: [
      { type: 'string' },
      {
        type: 'object',
        properties: { label: { type: 'string' }, icon: { type: 'string' } },
        required: ['label'],
        additionalProperties: false,
      },
    ],
  };
  defs.treeItem = {
    oneOf: [
      { type: 'string' },
      {
        type: 'object',
        properties: {
          label: { type: 'string' },
          icon: { type: 'string' },
          expanded: { type: 'boolean' },
          children: { type: 'array', items: ref('treeItem') },
        },
        required: ['label'],
        additionalProperties: false,
      },
    ],
  };

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: SCHEMA_ID,
    title: 'TUIStudio design (.tui version 1)',
    description:
      'A terminal UI design: one tree of components with their props, layout, style and event handler names. Written by TUIStudio and by coding agents; read by the tuistudio command and the code adapters.',
    type: 'object',
    properties: inOrder(TOP_KEYS, {
      version: { const: '1' },
      meta: {
        type: 'object',
        properties: inOrder(META_KEYS, {
          name: { type: 'string', description: "The design's name" },
          theme: { enum: [...THEME_LIST], description: 'Theme for ANSI colour names' },
          savedAt: { type: 'string', description: 'ISO 8601 time of the last save' },
        }),
        additionalProperties: false,
      },
      tree: { ...ref('node'), description: 'The root component, usually a Screen' },
    }),
    required: ['version', 'meta', 'tree'],
    additionalProperties: false,
    $defs: defs,
  };
}

function nodeDef(): Json {
  const perType = COMPONENTS.map((c) => {
    const then: { properties: Json } = { properties: { props: ref(`props.${c.type}`) } };
    if (!c.container) {
      then.properties.children = { maxItems: 0, description: `A ${c.type} has no children` };
    }
    return { if: { properties: { type: { const: c.type } } }, then };
  });
  return {
    type: 'object',
    properties: inOrder(NODE_KEYS, {
      id: { type: 'string', minLength: 1, description: 'Unique in the design; never shown' },
      type: { enum: COMPONENTS.map((c) => c.type) },
      name: {
        type: 'string',
        description: 'What code calls this component; make it unique and meaningful',
      },
      props: { type: 'object' },
      layout: ref('layout'),
      style: ref('style'),
      events: ref('events'),
      children: { type: 'array', items: ref('node') },
      locked: { type: 'boolean', description: 'Editor only: cannot be selected on the canvas' },
      hidden: { type: 'boolean', description: 'Not drawn' },
      collapsed: { type: 'boolean', description: 'Editor only: folded in the layers tree' },
    }),
    required: ['id', 'type', 'name', 'props', 'layout', 'style', 'events', 'children'],
    additionalProperties: false,
    allOf: perType,
  };
}

function eventsDef(): Json {
  return {
    type: 'object',
    description: 'Event name to the name of the handler function the program provides',
    properties: Object.fromEntries(EVENTS.map((e) => [e, ref('handler')])),
    additionalProperties: ref('handler'),
  };
}

function objectOf(fields: readonly Field[], description: string): Json {
  const properties = Object.fromEntries(
    fields.map((f) => [f.key, { ...kindSchema(f.kind), description: f.doc }])
  );
  return { type: 'object', description, properties, additionalProperties: false };
}

function kindSchema(kind: Kind): Json {
  switch (kind.kind) {
    case 'text':
      return { type: 'string' };
    case 'number':
      return { type: 'number' };
    case 'integer':
      return { type: 'integer', minimum: 0 };
    case 'bool':
      return { type: 'boolean' };
    case 'size':
      return ref('size');
    case 'color':
      return ref('color');
    case 'theme':
      return { enum: [...THEME_LIST] };
    case 'enum':
      return { enum: [...kind.values] };
    case 'strings':
      return { type: 'array', items: { type: 'string' } };
    case 'rows':
      return { type: 'array', items: { type: 'array', items: { type: ['string', 'number'] } } };
    case 'items':
      return { type: 'array', items: ref('item') };
    case 'tabs':
      return { type: 'array', items: ref('tab') };
    case 'crumbs':
      return { type: 'array', items: ref('crumb') };
    case 'treeItems':
      return { type: 'array', items: ref('treeItem') };
    case 'sides':
      return ref('sides');
    case 'gradient':
      return ref('gradient');
  }
}
