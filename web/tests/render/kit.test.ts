// The kit draws each component's content from data. The golden cells check
// the sample designs; these check what they cannot see (a cell too long for
// its column, a selection, where an entry is) one component at a time.
// Ported from tuistudio-rs/crates/core/tests/kit.rs.

import { describe, expect, test } from 'vitest';
import { Buffer, Cell, Modifier, Style, contains, kit, toText } from '../../src/core';

const GRAY = '#808080';
const GREEN = '#00ff00';
const WHITE = '#ffffff';

const text = (lines: kit.Lines) => lines.lines.map((l) => l.map(([t]) => t).join(''));
const item = (label: string): kit.ListItem => ({ label, icon: '•', hotkey: '' });
const menuItem = (label: string, over: Partial<kit.MenuItem> = {}): kit.MenuItem => ({
  label,
  icon: '',
  hotkey: '',
  separator: false,
  ...over,
});
const tab = (label: string): kit.Tab => ({ label, icon: '', status: false, hotkey: '' });

describe('kit', () => {
  test('a list reverses the selected entry only', () => {
    const list = { items: [item('one'), item('two'), item('three')], selected: 1 };
    const l = kit.list(list, 'start', 'start', Style.new(), Style.new());
    expect(text(l)).toEqual(['• one', '• two', '• three']);
    const reversed = l.lines.map((line) => contains(line[0][1].addModifier, Modifier.REVERSED));
    expect(reversed).toEqual([false, true, false]);
  });

  test('a table cell too long for its column ends in an ellipsis', () => {
    const t = {
      columns: ['Name', 'State'],
      rows: [['a very long name', 'ok'], ['short']],
    };
    // 2 columns in 21 cells: (21 - 3) / 2 = 9 each.
    const l = kit.table(t, 21, Style.new(), Style.new().withFg(GRAY));
    expect(text(l)).toEqual([
      'Name      State    ',
      '─────────┼─────────',
      'a very l… ok       ',
      'short              ',
    ]);
    expect(l.lines[0][0][1].fg).toBe(GRAY); // the heading is muted
    expect(l.lines[2][0][1].fg).toBeUndefined(); // the rows are not
  });

  test('a menu marks and bolds the selected entry and puts hotkeys at the edge', () => {
    const m = {
      items: [
        menuItem('One', { hotkey: '^1' }),
        menuItem('Two', { separator: true }),
        menuItem('Three'),
      ],
      selected: 0,
    };
    const l = kit.menu(m, kit.defaultMenuLook(), 12, Style.new(), Style.new());
    expect(text(l)).toEqual(['▶ One     ^1', '  Two', '────────────', '  Three']);
    expect(contains(l.lines[0][0][1].addModifier, Modifier.BOLD)).toBe(true);
    expect(contains(l.lines[1][0][1].addModifier, Modifier.BOLD)).toBe(false);
    // A separator is a rule between entries: none after the last one.
    const last = { items: [menuItem('One'), menuItem('Two', { separator: true })], selected: 0 };
    expect(text(kit.menu(last, kit.defaultMenuLook(), 6, Style.new(), Style.new()))).toEqual([
      '▶ One',
      '  Two',
    ]);
  });

  test('a menu in a row draws each style', () => {
    const m = { items: [menuItem('A'), menuItem('B')], selected: 1 };
    const row = (style: kit.MenuStyle): kit.MenuLook => ({
      ...kit.defaultMenuLook(),
      row: true,
      style,
      gap: 1,
    });
    const plain = kit.menu(m, row('plain'), 20, Style.new(), Style.new());
    expect(text(plain)).toEqual(['A B']);
    const filled = kit.menu(m, row('filled'), 20, Style.new(), Style.new());
    expect(text(filled)).toEqual([' A   B ']);
    expect(filled.lines[0][0][1].bg).toBe('#ffffff');
    const line = kit.menu(m, row('line'), 20, Style.new(), Style.new());
    expect(text(line)).toEqual(['╭───╮ ╭───╮', '│ A │ │ B │', '╰───╯ ╰───╯']);
  });

  test('a row menu draws a separator as a rule between entries', () => {
    const m = { items: [menuItem('A', { separator: true }), menuItem('B')], selected: 0 };
    const look = (style: kit.MenuStyle): kit.MenuLook => ({
      ...kit.defaultMenuLook(),
      row: true,
      style,
      gap: 1,
    });
    expect(text(kit.menu(m, look('plain'), 20, Style.new(), Style.new()))).toEqual(['A │ B']);
    expect(text(kit.menu(m, look('line'), 20, Style.new(), Style.new()))).toEqual([
      '╭───╮   ╭───╮',
      '│ A │ │ │ B │',
      '╰───╯   ╰───╯',
    ]);
  });

  test('tabs leave the active one open and run the baseline on', () => {
    const t = { tabs: [tab('A'), tab('B')], active: 1 };
    const l = kit.tabs(t, 14, 'start', Style.new());
    expect(text(l)).toEqual(['╭───╮╭───╮    ', '│ A ││ B │    ', '┴───┴╯   ╰────']);
    const centred = kit.tabs(t, 14, 'center', Style.new());
    expect(text(centred)[2]).toBe('──┴───┴╯   ╰──');
  });

  test('a check uses its look and an input dims its placeholder', () => {
    const look: kit.CheckLook = {
      on: '✓',
      off: ' ',
      brackets: ['[', ']'],
      onColor: GREEN,
      offColor: WHITE,
      labelColor: undefined,
    };
    const on = kit.check({ checked: true, label: 'Yes' }, look, Style.new());
    expect(text(on)).toEqual(['[✓] Yes']);
    expect(on.lines[0][0][1].fg).toBe(GREEN);
    const off = kit.check({ checked: false, label: 'No' }, look, Style.new());
    expect(text(off)).toEqual(['[ ] No']);
    expect(off.lines[0][0][1].fg).toBe(WHITE);

    const empty = kit.input({ value: '', placeholder: 'name' }, Style.new());
    expect(text(empty)).toEqual(['[name]']);
    expect(contains(empty.lines[0][1][1].addModifier, Modifier.DIM)).toBe(true);
    const typed = kit.input({ value: 'Ada', placeholder: 'name' }, Style.new());
    expect(contains(typed.lines[0][1][1].addModifier, Modifier.DIM)).toBe(false);
  });

  test('a breadcrumb too long for its box shortens the middle', () => {
    const crumb = (label: string): kit.Crumb => ({ label, icon: '' });
    const b = { items: [crumb('home'), crumb('projects'), crumb('tui')], separator: '>' };
    expect(text(kit.breadcrumb(b, 30, Style.new(), Style.new()))).toEqual(['home>projects>tui']);
    expect(text(kit.breadcrumb(b, 10, Style.new(), Style.new()))).toEqual(['home>…>tui']);
  });

  test('a tree draws guides and a toggle its knob', () => {
    const leaf = (label: string): kit.TreeItem => ({ label, children: [] });
    const t = { items: [{ label: 'src', children: [leaf('a'), leaf('b')] }, leaf('doc')] };
    expect(text(kit.tree(t, Style.new()))).toEqual(['┬', '├╼ src', '│  ├╼ a', '│  ╰╼ b', '╰╼ doc']);
    const on = kit.toggle({ on: true, label: '' }, Style.new(), GREEN);
    expect(text(on)).toEqual(['[ ●] Toggle']);
    expect(on.lines[0][0][1].fg).toBe(GREEN);
  });

  test('a tree is drawn from the top left of a bigger box', () => {
    const t = { items: [{ label: 'a', children: [] }] };
    const buf = Buffer.empty({ x: 0, y: 0, width: 8, height: 4 });
    const area = { x: 0, y: 0, width: 8, height: 4 };
    kit.tree(t, Style.new()).draw(buf, area, kit.area(0, 0, 8, 4));
    expect(toText(buf).split('\n').slice(0, 4)).toEqual([
      '┬       ',
      '╰╼ a    ',
      '        ',
      '        ',
    ]);
  });

  test('lines are drawn relative to the area and clipped to it', () => {
    const buf = Buffer.empty({ x: 0, y: 0, width: 10, height: 3 });
    const area = { x: 2, y: 1, width: 5, height: 2 };
    const lines = new kit.Lines([[['abcdefgh', Style.new()]]], 'start', 'start', 'start');
    // Design cell (1, 0) is buffer cell (3, 1); the text stops at the area's edge.
    lines.draw(buf, area, kit.area(1, 0, 20, 1));
    expect(toText(buf).split('\n')[1]).toBe('   abcd   ');
  });

  test('a button is bold, and dim (never bold) when disabled', () => {
    const b: kit.Button = {
      label: 'Save',
      iconLeft: '✓',
      iconRight: '',
      number: undefined,
      separated: false,
      disabled: false,
    };
    const on = kit.button(b, Style.new());
    expect(text(on)).toEqual(['✓ Save']);
    expect(contains(on.lines[0][0][1].addModifier, Modifier.BOLD)).toBe(true);
    // Even when the design's style is bold.
    const bold = Style.new().withModifier(Modifier.BOLD);
    const off = kit.button({ ...b, disabled: true }, bold);
    const cell = new Cell();
    cell.setStyle(off.lines[0][0][1]);
    expect(contains(cell.modifier, Modifier.DIM)).toBe(true);
    expect(contains(cell.modifier, Modifier.BOLD)).toBe(false);
    const apart = { ...b, separated: true, number: '3' };
    expect(text(kit.button(apart, Style.new()))).toEqual(['✓ 3 │ Save']);
  });

  test('entryAt finds the item under a cell', () => {
    // A list in a box at (10, 5), 8 wide, 4 high, centred down: rows 5 to 7.
    const list = { items: [item('one'), item('two'), item('three')], selected: 0 };
    const l = kit.list(list, 'start', 'center', Style.new(), Style.new());
    let at = kit.area(10, 5, 8, 4);
    expect(l.entryAt(at, 10, 5)).toBe(0);
    expect(l.entryAt(at, 17, 6)).toBe(1); // anywhere across the box
    expect(l.entryAt(at, 12, 7)).toBe(2);
    expect(l.entryAt(at, 12, 8)).toBeUndefined(); // below the entries
    expect(l.entryAt(at, 18, 6)).toBeUndefined(); // outside the box

    // A column menu: the rule after an entry is no entry.
    const m = { items: [menuItem('One', { separator: true }), menuItem('Two')], selected: 0 };
    const column = kit.menu(m, kit.defaultMenuLook(), 10, Style.new(), Style.new());
    at = kit.area(0, 0, 10, 3);
    expect(column.entryAt(at, 3, 0)).toBe(0);
    expect(column.entryAt(at, 3, 1)).toBeUndefined();
    expect(column.entryAt(at, 3, 2)).toBe(1);

    // A row menu: each entry's own columns, not the gap between.
    const row: kit.MenuLook = { ...kit.defaultMenuLook(), row: true, gap: 2 };
    const m2 = { items: [menuItem('One'), menuItem('Two')], selected: 0 };
    const r = kit.menu(m2, row, 20, Style.new(), Style.new());
    at = kit.area(0, 0, 20, 1);
    expect(r.entryAt(at, 2, 0)).toBe(0);
    expect(r.entryAt(at, 3, 0)).toBeUndefined(); // the gap
    expect(r.entryAt(at, 5, 0)).toBe(1);

    // Tabs, centred: "╭───╮╭───╮" in 14 cells starts at column 2.
    const t = kit.tabs({ tabs: [tab('A'), tab('B')], active: 0 }, 14, 'center', Style.new());
    at = kit.area(0, 0, 14, 3);
    expect(t.entryAt(at, 1, 1)).toBeUndefined();
    expect(t.entryAt(at, 2, 2)).toBe(0);
    expect(t.entryAt(at, 6, 0)).toBe(0);
    expect(t.entryAt(at, 7, 1)).toBe(1);
    expect(t.entryAt(at, 12, 1)).toBeUndefined();
  });

  test('wrap breaks words, keeps newlines and breaks long words', () => {
    expect(kit.wrap('hello brave new world', 11)).toEqual(['hello brave', 'new world']);
    expect(kit.wrap('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
    expect(kit.wrap('a\n\nb', 5)).toEqual(['a', '', 'b']);
  });

  test('wrap keeps the spaces a line starts with', () => {
    expect(kit.wrap('  Start / end', 20)).toEqual(['  Start / end']);
    expect(kit.wrap('ab\n  cd', 20)).toEqual(['ab', '  cd']);
    // A line that wraps still starts at its word, as before.
    expect(kit.wrap('aaa  bbb', 3)).toEqual(['aaa', 'bbb']);
    expect(kit.wrap('aaa bbb', 3)).toEqual(['aaa', 'bbb']);
  });

  test('numbers are written as JavaScript writes them, never in exponent form', () => {
    expect(kit.number(3)).toBe('3');
    expect(kit.number(-0)).toBe('0');
    expect(kit.number(2.5)).toBe('2.5');
    expect(kit.number(1e-7)).toBe('0.0000001');
    expect(kit.number(1.5e21)).toBe('1500000000000000000000');
    expect(kit.number(1e15)).toBe('1000000000000000');
  });

  test('a progress bar fills by value and fits its numbers', () => {
    const l = kit.progress({ value: 50, max: 100 }, 20, Style.new());
    expect(text(l)).toEqual(['[█████░░░░░░] 50/100']);
    expect(text(kit.progress({ value: 1, max: 0 }, 40, Style.new()))[0]).toBe(
      `[${'░'.repeat(20)}] 1/100`
    );
  });
});
