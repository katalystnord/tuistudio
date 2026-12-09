// The toolbar's small dialogs: save, changelog, help (the keyboard shortcuts)
// and about.

import { useState } from 'react';
import { useEscapeKey } from './useEscapeKey';
import { COMPONENT_HOTKEYS } from '../../../constants/components';
import { Github } from 'lucide-react';
import { useThemeStore } from '../../../stores';
import { buildTuiData, saveTuiData } from '../../../utils/fileOps';
import { isDesktop, openExternal } from '../../../utils/desktop';
import { CHANGELOG } from '../../../data/changelog';

export function SaveDialog({ onClose }: { onClose: () => void }) {
  useEscapeKey(onClose);
  const initial = buildTuiData();
  const [filename, setFilename] = useState(initial?.suggestedName ?? 'untitled.tui');
  const json = initial?.json ?? '';

  const handleSave = async () => {
    const name = filename.trim() || 'untitled.tui';
    await saveTuiData(json, name.endsWith('.tui') ? name : name + '.tui');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-xl shadow-2xl p-6 w-96"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-sm font-semibold mb-4">Save File</h2>
        <label className="block text-xs text-muted-foreground mb-1">File name</label>
        <input
          autoFocus
          value={filename}
          onChange={(e) => setFilename(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSave();
            if (e.key === 'Escape') onClose();
          }}
          className="w-full px-3 py-1.5 bg-input border border-border rounded-lg text-sm focus:border-primary focus:outline-none mb-4"
        />
        {isDesktop() || 'showSaveFilePicker' in window ? (
          <p className="text-[11px] text-muted-foreground mb-4">A save dialog will open next.</p>
        ) : (
          <p className="text-[11px] text-muted-foreground mb-4">
            The file will be saved to your Downloads folder.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-sm hover:bg-accent rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-3 py-1.5 text-sm bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg font-medium transition-colors"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

const isMacHelp = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
const modHelp = isMacHelp ? '⌘' : 'Ctrl+';

const SHORTCUT_GROUPS = [
  {
    title: 'General',
    shortcuts: [
      { key: `${modHelp}P`, label: 'Command Palette' },
      { key: `${modHelp}Z`, label: 'Undo' },
      { key: `${modHelp}⇧Z`, label: 'Redo' },
      { key: `${modHelp}S`, label: 'Save' },
      { key: `${modHelp}O`, label: 'Open' },
      { key: `${modHelp}E`, label: 'Export' },
      { key: `${modHelp}C`, label: 'Copy' },
      { key: `${modHelp}V`, label: 'Paste' },
      { key: 'Del / ⌫', label: 'Delete selected' },
    ],
  },
  {
    title: 'Add Component',
    shortcuts: Object.entries(COMPONENT_HOTKEYS).map(([type, key]) => ({ key, label: type })),
  },
];

const TYPE_BADGE: Record<string, string> = {
  feature: 'bg-primary/15 text-primary',
  improvement: 'bg-yellow-500/15 text-yellow-500',
  fix: 'bg-red-500/15 text-red-400',
  removed: 'bg-muted text-muted-foreground',
};
const TYPE_LABEL: Record<string, string> = {
  feature: 'New',
  improvement: 'Improved',
  fix: 'Fixed',
  removed: 'Removed',
};

export function ChangelogModal({ onClose }: { onClose: () => void }) {
  useEscapeKey(onClose);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-xl shadow-2xl p-6 w-[480px] max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-sm font-semibold mb-4 flex-shrink-0">Changelog</h2>

        <div className="overflow-y-auto flex-1 space-y-5 pr-1">
          {CHANGELOG.map((release) => (
            <div key={release.version}>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="text-xs font-semibold font-mono">v{release.version}</span>
                <span className="text-[10px] text-muted-foreground">{release.date}</span>
              </div>
              <div className="space-y-1.5 pl-2 border-l border-border/50">
                {release.changes.map((change, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs">
                    <span
                      className={`flex-shrink-0 mt-px px-1.5 py-px rounded text-[9px] font-medium uppercase tracking-wide ${TYPE_BADGE[change.type]}`}
                    >
                      {TYPE_LABEL[change.type]}
                    </span>
                    <span className="text-muted-foreground leading-relaxed">
                      {change.description}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 pt-4 border-t border-border flex justify-end flex-shrink-0">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-sm hover:bg-accent rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function HelpModal({ onClose }: { onClose: () => void }) {
  useEscapeKey(onClose);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-xl shadow-2xl p-6 w-[520px] max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-sm font-semibold mb-4">Keyboard Shortcuts</h2>

        <div className="grid grid-cols-2 gap-6">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">
                {group.title}
              </p>
              <div className="space-y-1">
                {group.shortcuts.map(({ key, label }) => (
                  <div key={key} className="flex items-center justify-between gap-4">
                    <span className="text-xs text-muted-foreground">{label}</span>
                    <kbd className="text-[10px] font-mono bg-muted border border-border rounded px-1.5 py-0.5 whitespace-nowrap">
                      {key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 pt-4 border-t border-border flex justify-end">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-sm hover:bg-accent rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function AboutModal({ onClose }: { onClose: () => void }) {
  useEscapeKey(onClose);
  const { darkMode } = useThemeStore();
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-xl shadow-2xl p-8 w-96 flex flex-col items-center gap-4 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={
            darkMode
              ? `${import.meta.env.BASE_URL}logo-tui-studio_dark.svg`
              : `${import.meta.env.BASE_URL}logo-tui-studio_light.svg`
          }
          alt="TUIStudio"
          className="w-16 h-16"
        />
        <div>
          <h2 className="text-base font-semibold">TUIStudio</h2>
          <p className="text-[11px] text-muted-foreground mt-0.5">Terminal UI Design Tool</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{__APP_VERSION__}</p>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          A Figma-like visual editor for designing Terminal User Interface applications.
          Drag-and-drop components, edit properties visually, and export to multiple TUI frameworks.
        </p>
        <div className="text-xs text-muted-foreground">
          Made by <span className="text-foreground font-medium">Javier Alonso</span>
        </div>
        <a
          href="https://github.com/katalystnord/tuistudio"
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            if (!isDesktop()) return;
            e.preventDefault();
            openExternal(e.currentTarget.href);
          }}
          className="flex items-center gap-2 px-4 py-2 bg-accent hover:bg-accent/80 rounded-lg text-sm font-medium transition-colors"
        >
          <Github className="w-4 h-4" />
          Source
        </a>
        <button
          onClick={onClose}
          className="text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  );
}
