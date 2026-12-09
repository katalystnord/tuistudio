// The .tui v1 JSON Schema, checked with an independent validator (ajv, draft
// 2020-12): the schema is valid, every sample design and every type's defaults
// pass, and typical mistakes fail. The committed copy at the repository root,
// schema/tui-v1.schema.json, must match what the code generates
// (UPDATE_SCHEMA=1 npx vitest run tests/model rewrites it).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, test } from 'vitest';
import { COMPONENTS, schema } from '../../src/model';
import { design, edgeDesign, node, sampleDesigns, type Json } from './helpers';

const committed = join(__dirname, '..', '..', '..', 'schema', 'tui-v1.schema.json');

// strictTypes off: like the Rust schema, `children: { maxItems: 0 }` for a
// type without children leaves `type: "array"` to the node's own definition,
// which ajv's strict mode would otherwise log for every such type.
function validator() {
  const ajv = new Ajv2020({ allErrors: true, allowUnionTypes: true, strictTypes: false });
  return ajv.compile(schema());
}

function errors(doc: unknown): string[] {
  const validate = validator();
  validate(doc);
  return (validate.errors ?? []).map((e) => `${e.instancePath}: ${e.message}`);
}

describe('schema', () => {
  test('is valid draft 2020-12', () => {
    const ajv = new Ajv2020();
    expect(ajv.validateSchema(schema()), JSON.stringify(ajv.errors)).toBe(true);
  });

  test("every sample design and every type's defaults pass", () => {
    for (const [file, doc] of sampleDesigns()) expect(errors(doc), file).toEqual([]);
    for (const c of COMPONENTS) expect(errors(design(node(c.type))), c.type).toEqual([]);
  });

  test('edge.tui fails where lint reports errors, and only there', () => {
    expect(errors(edgeDesign()).sort()).toEqual([
      "/tree/children/0/style/backgroundGradient: must have required property 'type'",
      '/tree/children/0/style/borderStyle: must be equal to one of the allowed values',
      '/tree/children/6/events/onFocus: must match pattern "^[A-Za-z_][A-Za-z0-9_]*$"',
      "/tree/children/8/style/backgroundGradient: must have required property 'type'",
    ]);
  });

  test('typical mistakes fail', () => {
    const cases: [string, Json][] = [];
    const add = (what: string, type: string, change: (n: Json) => void) => {
      const n = node(type);
      change(n);
      cases.push([what, design(n)]);
    };
    add('misspelt prop', 'Button', (n) => (n.props.lable = 'Save'));
    add('misspelt key in a menu item', 'Menu', (n) => (n.props.items[1].hotky = '^S'));
    add('bad enum value', 'Box', (n) => (n.layout.direction = 'vertical'));
    add('wrong value type', 'Text', (n) => (n.props.wrap = 'yes'));
    add('negative index', 'List', (n) => (n.props.selectedIndex = -1));
    add('children in a Button', 'Button', (n) => (n.children = [node('Text')]));
    add('handler that is not an identifier', 'Button', (n) => (n.events.onClick = 'save file'));
    add('unknown component type', 'Text', (n) => (n.type = 'Label'));
    add('unknown colour name', 'Text', (n) => (n.style.color = 'orange'));
    add('bad size', 'Text', (n) => (n.props.width = 'half'));
    add('node without a name', 'Text', (n) => delete n.name);
    add('node with an empty id', 'Text', (n) => (n.id = ''));
    add('unknown node key', 'Text', (n) => (n.extra = 1));
    const wrongVersion = design(node('Text'));
    wrongVersion.version = '2';
    cases.push(['wrong version', wrongVersion]);
    const unknownTop = design(node('Text'));
    unknownTop.extra = true;
    cases.push(['unknown top-level key', unknownTop]);
    for (const [what, doc] of cases) expect(errors(doc), `${what} should fail`).not.toEqual([]);
  });

  test('the committed schema file is current', () => {
    const fresh = JSON.stringify(schema(), null, 2) + '\n';
    if (process.env.UPDATE_SCHEMA) {
      mkdirSync(dirname(committed), { recursive: true });
      writeFileSync(committed, fresh);
    }
    let onDisk = '';
    try {
      onDisk = readFileSync(committed, 'utf8');
    } catch {
      // missing: the comparison below fails
    }
    expect(
      onDisk === fresh,
      `${committed} is out of date; run UPDATE_SCHEMA=1 npx vitest run tests/model`
    ).toBe(true);
  });
});
