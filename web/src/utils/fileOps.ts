// Save and open .tui files, and follow the open file on disk.
//
// The editor remembers the file it opened or last saved: on desktop its path
// (desktop.go), in Chrome and Edge a File System Access handle. Ctrl/Cmd+S
// writes back to it, and when someone else changes it (a coding agent, a text
// editor, git) the canvas loads the new version. If the editor has unsaved
// changes of its own, it asks first.

import { useComponentStore } from '../stores/componentStore';
import { useThemeStore } from '../stores/themeStore';
import { useSelectionStore } from '../stores/selectionStore';
import {
  askReload,
  isDesktop,
  onDesignChanged,
  openDesign,
  saveDesign,
  saveDesignAs,
  showMessage,
  startupDesign,
} from './desktop';
import { designForSave, serializeDesign } from '../model';

/**
 * The file last opened, as parsed. Saving keeps its keys the editor does not
 * use (unknown top-level and meta keys) and their order; the tree comes from
 * the store, which keeps the loaded nodes' unknown keys itself.
 */
let opened: Record<string, unknown> | null = null;

/** A File System Access handle, as far as this file uses it. */
interface FileHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}

/** The open file: a desktop path or a browser handle. */
let current: { path?: string; handle?: FileHandle } = {};

/** The tree as last loaded or saved, to tell whether there are unsaved changes. */
let savedTree: string | null = null;

const treeText = () => JSON.stringify(useComponentStore.getState().root);

/** Whether the design has changes that are not in the open file. */
export function hasUnsavedChanges(): boolean {
  return savedTree !== null && treeText() !== savedTree;
}

/** The open file's name, if there is one. */
export function currentFileName(): string | null {
  if (current.path) return current.path.split(/[\\/]/).pop() ?? current.path;
  return current.handle?.name ?? null;
}

/** Build the JSON payload + suggested filename from current store state. */
export function buildTuiData(): { json: string; suggestedName: string } | null {
  const root = useComponentStore.getState().root;
  if (!root) return null;
  const theme = useThemeStore.getState().currentTheme;
  const data = designForSave(opened, root, theme);
  return {
    json: serializeDesign(data),
    suggestedName: currentFileName() ?? `${root.name.toLowerCase().replace(/\s+/g, '-')}.tui`,
  };
}

/** Remembers that `json` is what the open file now holds. */
function saved(json: string): void {
  opened = JSON.parse(json);
  savedTree = treeText();
  lastSeen = json;
}

/**
 * Save to the open file, without a dialog. Returns false when no file is
 * open (the caller then asks where to save).
 */
export async function saveToCurrentFile(): Promise<boolean> {
  const data = buildTuiData();
  if (!data) return false;
  // Before writing: a browser poll that reads the file while it is being
  // written must see the editor's own save, not someone else's change.
  const before = lastSeen;
  lastSeen = data.json;
  try {
    if (isDesktop() && current.path) {
      await saveDesign(current.path, data.json);
    } else if (current.handle) {
      const w = await current.handle.createWritable();
      await w.write(data.json);
      await w.close();
    } else {
      lastSeen = before;
      return false;
    }
  } catch (err) {
    lastSeen = before;
    await showMessage(`Failed to save file: ${err}`);
    return true;
  }
  saved(data.json);
  return true;
}

/**
 * Save a JSON payload to disk, asking where.
 * Must be called directly from a button click so showSaveFilePicker can get
 * the browser's user-activation token. Falls back to a plain download.
 */
export async function saveTuiData(json: string, filename: string): Promise<void> {
  if (isDesktop()) {
    try {
      const path = await saveDesignAs(filename, json);
      if (path) {
        current = { path };
        saved(json);
      }
    } catch (err) {
      await showMessage(`Failed to save file: ${err}`);
    }
    return;
  }
  if ('showSaveFilePicker' in window) {
    try {
      const fileHandle = await (window as any).showSaveFilePicker({
        suggestedName: filename,
        startIn: 'downloads',
        types: [{ description: 'TUI Studio File', accept: { 'application/json': ['.tui'] } }],
      });
      const writable = await fileHandle.createWritable();
      await writable.write(json);
      await writable.close();
      current = { handle: fileHandle };
      saved(json);
      await followHandle();
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      // fall through to download on unexpected errors
    }
  }
  // Fallback: trigger browser download
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Load the text of a .tui file into the editor. Returns whether it loaded. */
export function loadTuiText(text: string): boolean {
  try {
    const data = JSON.parse(text);
    if (data.version === '1' && data.tree) {
      opened = data;
      useComponentStore.getState().loadRoot(data.tree);
      if (data.meta?.theme) useThemeStore.getState().setTheme(data.meta.theme);
      useSelectionStore.getState().clearSelection();
      savedTree = treeText();
      lastSeen = text;
      return true;
    }
    void showMessage('Invalid .tui file');
  } catch {
    void showMessage('Invalid .tui file');
  }
  return false;
}

export async function openTuiFile(): Promise<void> {
  if (isDesktop()) {
    try {
      const file = await openDesign();
      if (file && loadTuiText(file.content)) current = { path: file.path };
    } catch (err) {
      await showMessage(`Failed to open file: ${err}`);
    }
  } else if ('showOpenFilePicker' in window) {
    try {
      const [fileHandle] = await (window as any).showOpenFilePicker({
        types: [{ description: 'TUI Studio File', accept: { 'application/json': ['.tui'] } }],
        multiple: false,
      });
      if (loadTuiText(await (await fileHandle.getFile()).text())) {
        current = { handle: fileHandle };
        await followHandle();
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') void showMessage('Failed to open file');
    }
  } else {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.tui,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (file && loadTuiText(await file.text())) current = {};
    };
    input.click();
  }
}

// ---------------------------------------------------------------- following

/** The open file's text as last read or written by the editor. */
let lastSeen: string | null = null;
let asking = false;
/** The newest text that arrived while the question was open. */
let arrived: string | null = null;

/**
 * The open file changed on disk to `text`: load it, or, if the editor has
 * unsaved changes, ask first. Exported for tests.
 */
export async function fileChanged(text: string, name: string): Promise<void> {
  if (asking) {
    arrived = text;
    return;
  }
  if (text === lastSeen) return;
  lastSeen = text;
  if (hasUnsavedChanges()) {
    asking = true;
    arrived = null;
    let load: boolean;
    try {
      load = isDesktop()
        ? await askReload(name)
        : window.confirm(`${name} changed on disk. Load it and lose your unsaved changes?`);
    } finally {
      asking = false;
    }
    // A newer version saved while the question was open: the answer is
    // about the file, so it applies to the newest text.
    if (arrived !== null) {
      text = arrived;
      lastSeen = text;
      arrived = null;
    }
    if (!load) return;
  }
  const selected = [...useSelectionStore.getState().selectedIds];
  if (loadTuiText(text)) {
    // Keep the selection where the same components are still there.
    const keep = selected.filter((id) => useComponentStore.getState().getComponent(id));
    if (keep.length > 0) useSelectionStore.getState().selectMultiple(keep);
  }
}

let polling: ReturnType<typeof setInterval> | null = null;

/** In the browser, check the open file handle for changes once a second. */
async function followHandle(): Promise<void> {
  if (polling) clearInterval(polling);
  const handle = current.handle;
  if (!handle) return;
  let stamp = (await handle.getFile()).lastModified;
  polling = setInterval(async () => {
    if (current.handle !== handle) return;
    try {
      const file = await handle.getFile();
      if (file.lastModified === stamp) return;
      stamp = file.lastModified;
      await fileChanged(await file.text(), handle.name);
    } catch {
      // Gone for a moment while another program replaces it.
    }
  }, 1000);
}

let started = false;

/**
 * Desktop start-up: open the .tui file named on the command line, and follow
 * changes to the open design. Call once.
 */
export async function startFileFollowing(): Promise<void> {
  if (started || !isDesktop()) return;
  started = true;
  onDesignChanged((file) => {
    if (file.path === current.path) void fileChanged(file.content, currentFileName() ?? file.path);
  });
  try {
    const file = await startupDesign();
    if (file && loadTuiText(file.content)) current = { path: file.path };
  } catch (err) {
    await showMessage(`Failed to open ${err}`);
  }
}
