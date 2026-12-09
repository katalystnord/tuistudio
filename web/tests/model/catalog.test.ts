// The catalogue: one entry per COMPONENT_LIBRARY type, with its defaults as the
// editor saves them, and every default key known to the catalogue.

import { describe, expect, test } from 'vitest';
import { COMPONENT_LIBRARY, canHaveChildren } from '../../src/constants/components';
import { COMPONENTS, EVENTS, LAYOUT_FIELDS, STYLE_FIELDS, component } from '../../src/model';

describe('catalogue', () => {
  test('has every COMPONENT_LIBRARY type once, in its order, with its defaults', () => {
    const library = Object.values(COMPONENT_LIBRARY);
    expect(COMPONENTS.map((c) => c.type)).toEqual(library.map((d) => d.type));
    expect(COMPONENTS).toHaveLength(21);
    for (const def of library) {
      const c = component(def.type)!;
      expect(c.title).toBe(def.name);
      expect(c.description).toBe(def.description);
      expect(c.category).toBe(def.category);
      expect(c.container).toBe(canHaveChildren(def.type));
      // As saved: JSON drops Button's `number: undefined`.
      expect(c.defaults).toEqual(
        JSON.parse(
          JSON.stringify({
            props: def.defaultProps,
            layout: def.defaultLayout,
            style: def.defaultStyle,
            events: def.defaultEvents ?? {},
          })
        )
      );
    }
    expect(component('Nope')).toBeUndefined();
  });

  test('the containers are the ones the Rust catalogue names', () => {
    expect(COMPONENTS.filter((c) => c.container).map((c) => c.type)).toEqual([
      'Screen',
      'Box',
      'Grid',
      'List',
      'Tree',
      'Menu',
      'Tabs',
      'Modal',
    ]);
  });

  test('every default uses only fields the catalogue knows', () => {
    for (const c of COMPONENTS) {
      for (const key of Object.keys(c.defaults.props)) {
        expect(
          c.allProps.some((p) => p.key === key),
          `${c.type}: prop ${key}`
        ).toBe(true);
      }
      for (const key of Object.keys(c.defaults.layout)) {
        expect(
          LAYOUT_FIELDS.some((p) => p.key === key),
          `${c.type}: layout ${key}`
        ).toBe(true);
      }
      for (const key of Object.keys(c.defaults.style)) {
        expect(
          STYLE_FIELDS.some((p) => p.key === key),
          `${c.type}: style ${key}`
        ).toBe(true);
      }
      for (const key of Object.keys(c.defaults.events)) {
        expect(EVENTS, `${c.type}: event ${key}`).toContain(key);
      }
      expect(c.defaults.layout.type, `${c.type}: layout.type`).toBeDefined();
    }
  });
});
