// Manages the user-selected download folder for exports

import { isDesktop, chooseFolder, writeIntoFolder } from './desktop';

let _directoryHandle: FileSystemDirectoryHandle | null = null;

// Desktop only: a real path survives a restart, unlike a browser directory
// handle, so the folder keeps working after a reload.
const FOLDER_PATH_KEY = 'settings-download-folder-path';

export function isDirectoryPickerSupported(): boolean {
  return isDesktop() || 'showDirectoryPicker' in window;
}

export function getDownloadFolderName(): string {
  return localStorage.getItem('settings-download-folder') || '';
}

export async function selectDownloadFolder(): Promise<string | null> {
  if (isDesktop()) {
    const path = await chooseFolder('Choose Download Folder');
    if (!path) return null;
    const name = path.split(/[\\/]/).filter(Boolean).pop() || path;
    localStorage.setItem(FOLDER_PATH_KEY, path);
    localStorage.setItem('settings-download-folder', name);
    return name;
  }
  if (!isDirectoryPickerSupported()) return null;
  try {
    _directoryHandle = await (window as any).showDirectoryPicker();
    const name = _directoryHandle!.name;
    localStorage.setItem('settings-download-folder', name);
    return name;
  } catch (err) {
    // User cancelled or permission denied — not an error worth reporting
    const isAbort =
      err instanceof DOMException && (err.name === 'AbortError' || err.name === 'SecurityError');
    if (!isAbort) console.warn('selectDownloadFolder:', err);
    return null;
  }
}

/**
 * Save content to the user's selected download folder.
 * Returns true on success, false if no folder is selected or write fails.
 */
export function clearDownloadFolder(): void {
  _directoryHandle = null;
  localStorage.removeItem(FOLDER_PATH_KEY);
  localStorage.removeItem('settings-download-folder');
}

export async function saveToDownloadFolder(content: string, filename: string): Promise<boolean> {
  if (isDesktop()) {
    const folder = localStorage.getItem(FOLDER_PATH_KEY);
    if (!folder) return false;
    try {
      await writeIntoFolder(folder, filename, content);
      return true;
    } catch (err) {
      console.warn('saveToDownloadFolder:', err);
      return false;
    }
  }
  if (!_directoryHandle) return false;
  try {
    const fileHandle = await (_directoryHandle as any).getFileHandle(filename, { create: true });

    const writable = await (fileHandle as any).createWritable();
    await writable.write(content);
    await writable.close();
    return true;
  } catch (err) {
    console.warn('saveToDownloadFolder:', err);
    return false;
  }
}
