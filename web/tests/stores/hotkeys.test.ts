// The keys that add components: one table, read by the shortcut handler, the
// toolbar and Help. Two maps used to disagree (r added a Radio while Help said
// Box).

import { expect, test } from 'vitest';
import {
  COMPONENT_HOTKEYS,
  COMPONENT_LIBRARY,
  componentForKey,
} from '../../src/constants/components';

test('every component but the Screen has its own key', () => {
  const types = Object.keys(COMPONENT_LIBRARY).filter((t) => t !== 'Screen');
  expect(Object.keys(COMPONENT_HOTKEYS).sort()).toEqual(types.sort());
  const keys = Object.values(COMPONENT_HOTKEYS);
  expect(new Set(keys).size).toBe(keys.length);
});

test('a key finds its component, either case', () => {
  expect(componentForKey('x')).toBe('Box');
  expect(componentForKey('R')).toBe('Radio');
  expect(componentForKey('q')).toBeUndefined();
});
