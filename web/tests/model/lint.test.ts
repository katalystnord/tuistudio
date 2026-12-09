// lint reports what the schema rejects, with the component and field named.
// The cases and messages are the Rust rewrite's (crates/core/tests/lint.rs and
// the unit tests in crates/core/src/lint.rs), word for word.

import { describe, expect, test } from 'vitest';
import {
  COMPONENTS,
  editDistance,
  formatProblem,
  isIdentifier,
  lint,
  suggest,
  summary,
} from '../../src/model';
import { EDGE_ERRORS, design, edgeDesign, node, sampleDesigns, type Json } from './helpers';

/** The one problem lint finds in a design holding `n`, as text. */
function onlyProblem(n: Json): string {
  const problems = lint(design(n));
  expect(problems, JSON.stringify(problems, null, 2)).toHaveLength(1);
  return formatProblem(problems[0]);
}

describe('lint', () => {
  test('clean designs have no errors', () => {
    for (const c of COMPONENTS)
      expect(lint(design(node(c.type))), `defaults of ${c.type}`).toEqual([]);
    for (const [file, doc] of sampleDesigns()) {
      expect(
        lint(doc).filter((p) => p.severity === 'error'),
        file
      ).toEqual([]);
    }
  });

  test('edge.tui has the three errors the Rust check reports', () => {
    expect(lint(edgeDesign()).map(formatProblem)).toEqual(EDGE_ERRORS);
  });

  test('mistakes are named precisely', () => {
    let n = node('Button');
    n.props.lable = 'Save';
    expect(onlyProblem(n)).toBe(
      'warning: x (Button x) props.lable: unknown props key; did you mean "label"?'
    );

    n = node('Box');
    n.layout.direction = 'vertical';
    expect(onlyProblem(n)).toBe(
      'error: x (Box x) layout.direction: expected one of row, column, found "vertical"'
    );

    n = node('Button');
    n.children = [
      {
        id: 'y',
        type: 'Text',
        name: 'y',
        props: {},
        layout: { type: 'none' },
        style: {},
        events: {},
        children: [],
      },
    ];
    expect(onlyProblem(n)).toBe('error: x (Button x) children: a Button cannot have children');

    n = node('Button');
    n.events.onClick = 'save file';
    expect(onlyProblem(n)).toBe(
      'error: x (Button x) events.onClick: handler "save file" is not an identifier'
    );

    n = node('Text');
    n.type = 'Txt';
    expect(onlyProblem(n)).toBe(
      'error: x (Txt x) type: unknown component type "Txt"; did you mean "Text"?'
    );

    n = node('Text');
    n.style.color = 'gren';
    expect(onlyProblem(n)).toBe(
      'error: x (Text x) style.color: unknown colour "gren"; use #rrggbb or an ANSI name; did you mean "green"?'
    );

    n = node('Menu');
    n.props.items[1].hotky = '^S';
    expect(onlyProblem(n)).toBe(
      'error: x (Menu x) props.items[1].hotky: unknown key; did you mean "hotkey"?'
    );

    n = node('Tree');
    n.props.items[0].children[1].children[0].label = 3;
    expect(onlyProblem(n)).toBe(
      'error: x (Tree x) props.items[0].children[1].children[0].label: every entry needs a label (text)'
    );

    n = node('Text');
    n.id = 'root';
    const all = lint(design(n)).map(formatProblem);
    expect(all.filter((p) => p.includes('id "root" is used 2 times'))).toHaveLength(2);
  });

  test('a wrong value type is an error, an unknown key a warning', () => {
    const n = node('Text');
    n.props.wrap = 'yes';
    n.style.colour = 'red';
    const problems = lint(design(n));
    expect(problems.map((p) => [p.severity, p.path, p.message])).toEqual([
      ['error', 'x props.wrap', 'expected true or false, found "yes"'],
      ['warning', 'x style.colour', 'unknown style key; did you mean "color"?'],
    ]);
    expect(summary(problems)).toBe('1 error, 1 warning');
  });

  test('duplicate names are warnings, missing names too', () => {
    const d = design(node('Text'));
    d.tree.children.push({ ...node('Text'), id: 'y' });
    d.tree.children.push({ ...node('Text'), id: 'z', name: '' });
    expect(lint(d).map(formatProblem)).toEqual([
      'warning: x (Text x) name: name "x" is used 2 times; code cannot tell them apart',
      'warning: x (Text y) name: name "x" is used 2 times; code cannot tell them apart',
      'warning: (no name) (Text z) name: has no name; code cannot refer to it',
    ]);
  });

  test('file-level problems: version, unknown keys, theme', () => {
    const d = design(node('Text'));
    d.version = '2';
    d.extra = 1;
    d.meta.autor = 'me';
    d.meta.theme = 'nrod';
    expect(lint(d).map(formatProblem)).toEqual([
      'error: version: unsupported version "2"; this format is "1"',
      'warning: extra: unknown key',
      'warning: meta.autor: unknown key',
      'warning: meta.theme: unknown theme "nrod"; drawn with dracula; did you mean "nord"?',
    ]);
  });

  test('what a typed loader would refuse is reported, not thrown', () => {
    const n = node('Text');
    n.id = 5;
    n.children = 'none';
    n.props = [];
    const messages = lint(design(n)).map((p) => `${p.field}: ${p.message}`);
    expect(messages).toContain('id: expected text, found 5');
    expect(messages).toContain('props: expected an object, found a list');
    expect(messages).toContain('children: expected a list, found "none"');
    expect(lint(null).map(formatProblem)).toEqual([
      'error: (file): expected an object, found null',
    ]);
  });

  test('suggestions, distances and identifiers', () => {
    expect(suggest('lable', ['label', 'value'])).toBe('; did you mean "label"?');
    expect(suggest('zzzzzz', ['label'])).toBe('');
    expect(suggest('ONCLIK', ['onClick'])).toBe('; did you mean "onClick"?');
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('世界', '世')).toBe(1);
    expect(isIdentifier('handle_click2') && isIdentifier('_x')).toBe(true);
    expect(
      isIdentifier('2x') || isIdentifier('save file') || isIdentifier('') || isIdentifier('a-b')
    ).toBe(false);
  });
});
