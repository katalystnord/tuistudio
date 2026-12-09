// @vitest-environment jsdom
// Following the open file: a change on disk loads into the editor, unless the
// editor has unsaved changes and the user keeps them.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, test, vi } from 'vitest';

// The browser path of fileOps (no desktop binding); confirm() is the question.
const confirm = vi.fn(() => true);
window.confirm = confirm;

const { fileChanged, hasUnsavedChanges, loadTuiText, saveToCurrentFile, saveTuiData } =
  await import('../../src/utils/fileOps');
const { useComponentStore } = await import('../../src/stores/componentStore');
const { useSelectionStore } = await import('../../src/stores/selectionStore');

const text = readFileSync(join(__dirname, '../layout/designs/dashboard.tui'), 'utf8');
const design = JSON.parse(text);

/** The design with the title Text's content changed, as another program would save it. */
function changedOnDisk(content: string): string {
  const d = structuredClone(design);
  const walk = (n: { name: string; props: Record<string, unknown>; children: unknown[] }) => {
    if (n.name === 'title') n.props.content = content;
    n.children.forEach((c) => walk(c as typeof n));
  };
  walk(d.tree);
  return JSON.stringify(d, null, 2);
}

const title = () => {
  let found: unknown;
  const walk = (n: { name: string; props: Record<string, unknown>; children: unknown[] }) => {
    if (n.name === 'title') found = n.props.content;
    n.children.forEach((c) => walk(c as typeof n));
  };
  walk(useComponentStore.getState().root as never);
  return found;
};

const titleId = () => {
  let id = '';
  const walk = (n: { id: string; name: string; children: unknown[] }) => {
    if (n.name === 'title') id = n.id;
    n.children.forEach((c) => walk(c as typeof n));
  };
  walk(useComponentStore.getState().root as never);
  return id;
};

describe('following the open file', () => {
  beforeEach(() => {
    confirm.mockClear();
    expect(loadTuiText(text)).toBe(true);
  });

  test('a change on disk loads when there are no unsaved changes', async () => {
    expect(hasUnsavedChanges()).toBe(false);
    await fileChanged(changedOnDisk('From the agent'), 'dashboard.tui');
    expect(title()).toBe('From the agent');
    expect(confirm).not.toHaveBeenCalled();
    expect(hasUnsavedChanges()).toBe(false);
  });

  test('the selection stays on components that are still there', async () => {
    useSelectionStore.getState().select(titleId());
    await fileChanged(changedOnDisk('Moved on'), 'dashboard.tui');
    expect([...useSelectionStore.getState().selectedIds]).toEqual([titleId()]);
  });

  test('with unsaved changes it asks, and keeping them keeps them', async () => {
    useComponentStore.getState().updateProps(titleId(), { content: 'Mine' });
    expect(hasUnsavedChanges()).toBe(true);
    confirm.mockReturnValueOnce(false);
    await fileChanged(changedOnDisk('Theirs'), 'dashboard.tui');
    expect(confirm).toHaveBeenCalledOnce();
    expect(title()).toBe('Mine');
  });

  test('with unsaved changes it asks, and loading drops them', async () => {
    useComponentStore.getState().updateProps(titleId(), { content: 'Mine' });
    confirm.mockReturnValueOnce(true);
    await fileChanged(changedOnDisk('Theirs'), 'dashboard.tui');
    expect(title()).toBe('Theirs');
    expect(hasUnsavedChanges()).toBe(false);
  });

  test('the same text again is not a change', async () => {
    await fileChanged(text, 'dashboard.tui');
    useComponentStore.getState().updateProps(titleId(), { content: 'Mine' });
    await fileChanged(text, 'dashboard.tui');
    expect(confirm).not.toHaveBeenCalled();
    expect(title()).toBe('Mine');
  });

  test('undo does not go back across an open', () => {
    useComponentStore.getState().updateProps(titleId(), { content: 'Before' });
    expect(loadTuiText(changedOnDisk('Opened'))).toBe(true);
    useComponentStore.getState().undo();
    expect(title()).toBe('Opened');
  });

  test('a newer change saved while the question is open is the one loaded', async () => {
    useComponentStore.getState().updateProps(titleId(), { content: 'Mine' });
    confirm.mockImplementationOnce(() => {
      void fileChanged(changedOnDisk('Newer'), 'dashboard.tui');
      return true;
    });
    await fileChanged(changedOnDisk('Older'), 'dashboard.tui');
    expect(title()).toBe('Newer');
    // and the newer text is not asked about again
    await fileChanged(changedOnDisk('Newer'), 'dashboard.tui');
    expect(confirm).toHaveBeenCalledOnce();
  });

  test('a poll during a save by the editor is not a change', async () => {
    let onDisk = text;
    const handle = {
      name: 'dashboard.tui',
      getFile: async () => ({ lastModified: 1, text: async () => onDisk }),
      createWritable: async () => ({
        write: async (data: string) => {
          onDisk = data;
          // the browser's poll reads the file while the save is under way
          await fileChanged(onDisk, 'dashboard.tui');
        },
        close: async () => {},
      }),
    };
    (window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker = async () => handle;
    await saveTuiData(text, 'dashboard.tui');
    useComponentStore.getState().updateProps(titleId(), { content: 'Mine' });
    expect(await saveToCurrentFile()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(title()).toBe('Mine');
    expect(hasUnsavedChanges()).toBe(false);
  });
});
