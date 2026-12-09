// Native file access when running inside the desktop build.
//
// The desktop app (Wails, repo root) binds a Go `Desktop` object into the page
// as window.go.main.Desktop and adds its own runtime as window.runtime. In a
// normal browser neither exists, and every caller keeps its web behaviour.
//
// Dialog cancels come back as null, never as an exception.

export interface FileType {
  label: string;
  /** Semicolon-separated globs, e.g. "*.tui". */
  pattern: string;
}

interface DesktopBinding {
  SaveTextAs(suggestedName: string, types: FileType[], content: string): Promise<string>;
  OpenText(types: FileType[]): Promise<{ path: string; content: string }>;
  ChooseFolder(title: string): Promise<string>;
  WriteIntoFolder(folder: string, name: string, content: string): Promise<void>;
  ShowMessage(title: string, message: string): Promise<void>;
  OpenDesign(): Promise<OpenedFile>;
  StartupDesign(): Promise<OpenedFile>;
  SaveDesign(path: string, content: string): Promise<string>;
  SaveDesignAs(suggestedName: string, content: string): Promise<string>;
  CloseDesign(): Promise<void>;
  AskReload(path: string): Promise<boolean>;
}

/** A file and its text; an empty path means none (a cancelled dialog). */
export interface OpenedFile {
  path: string;
  content: string;
}

interface WailsRuntime {
  BrowserOpenURL(url: string): void;
  ClipboardSetText(text: string): Promise<boolean>;
  EventsOn(name: string, callback: (...data: unknown[]) => void): () => void;
}

type DesktopWindow = Window & {
  go?: { main?: { Desktop?: DesktopBinding } };
  runtime?: WailsRuntime;
};

function binding(): DesktopBinding | undefined {
  return (window as DesktopWindow).go?.main?.Desktop;
}

export function isDesktop(): boolean {
  return binding() !== undefined;
}

function desktop(): DesktopBinding {
  const d = binding();
  if (!d) throw new Error('Not running in the desktop app');
  return d;
}

export const TUI_FILE: FileType = { label: 'TUI Studio File', pattern: '*.tui' };

/** Save dialog, then write. Returns the chosen path, or null if cancelled. */
export async function saveTextAs(
  suggestedName: string,
  content: string,
  types: FileType[] = []
): Promise<string | null> {
  return (await desktop().SaveTextAs(suggestedName, types, content)) || null;
}

/** Open dialog, then read. Returns null if cancelled. */
export async function openText(types: FileType[] = []): Promise<string | null> {
  const file = await desktop().OpenText(types);
  return file.path ? file.content : null;
}

/** Folder dialog. Returns the absolute path, or null if cancelled. */
export async function chooseFolder(title: string): Promise<string | null> {
  return (await desktop().ChooseFolder(title)) || null;
}

/** Write (or overwrite) `name` directly inside `folder`. */
export function writeIntoFolder(folder: string, name: string, content: string): Promise<void> {
  return desktop().WriteIntoFolder(folder, name, content);
}

/** Native message box on desktop, alert() in the browser. */
export async function showMessage(message: string): Promise<void> {
  if (isDesktop()) await desktop().ShowMessage('TUIStudio', message);
  else alert(message);
}

/** System clipboard, through the desktop runtime when there is one. */
export async function copyText(text: string): Promise<void> {
  const rt = (window as DesktopWindow).runtime;
  if (isDesktop() && rt) await rt.ClipboardSetText(text);
  else await navigator.clipboard.writeText(text);
}

/** Opens a link in the system browser on desktop, a new tab otherwise. */
export function openExternal(url: string): void {
  const rt = (window as DesktopWindow).runtime;
  if (isDesktop() && rt) rt.BrowserOpenURL(url);
  else window.open(url, '_blank', 'noopener');
}

// The open design file (desktop.go's design.go): Save writes back to it, and
// a change on disk by someone else arrives as the "design:changed" event.

/** Open dialog for a .tui file, which becomes the open design. Null if cancelled. */
export async function openDesign(): Promise<OpenedFile | null> {
  const f = await desktop().OpenDesign();
  return f.path ? f : null;
}

/** The .tui file named on the command line, opened; null if none. */
export async function startupDesign(): Promise<OpenedFile | null> {
  const f = await desktop().StartupDesign();
  return f.path ? f : null;
}

/**
 * Write the design the page has open, at `path` (a file the user opened or
 * saved through a dialog). Returns its path.
 */
export function saveDesign(path: string, content: string): Promise<string> {
  return desktop().SaveDesign(path, content);
}

/** Save dialog, then write; the file becomes the open design. Null if cancelled. */
export async function saveDesignAs(suggestedName: string, content: string): Promise<string | null> {
  return (await desktop().SaveDesignAs(suggestedName, content)) || null;
}

/** Asks whether to load the changed file and drop unsaved changes. */
export function askReload(path: string): Promise<boolean> {
  return desktop().AskReload(path);
}

/** Calls `onChange` whenever the open design changes on disk. Returns an unsubscribe function. */
export function onDesignChanged(onChange: (file: OpenedFile) => void): () => void {
  const rt = (window as DesktopWindow).runtime;
  if (!isDesktop() || !rt) return () => {};
  return rt.EventsOn('design:changed', (data) => onChange(data as OpenedFile));
}
