// Top toolbar with controls. Its dialogs and menu are in toolbar/.

import { useState, useEffect } from 'react';
import { Undo2, Redo2, ZoomIn, ZoomOut, Grid3x3, Save, Palette, Search } from 'lucide-react';
import { useComponentStore, useCanvasStore, useThemeStore } from '../../stores';
import { ExportModal } from '../export/ExportModal';
import { THEME_NAMES } from '../../stores/themeStore';
import { ComponentToolbar } from './ComponentToolbar';
import { applyAccentColor, type AccentPreset } from './toolbar/accent';
import type { ThemeName } from '../../core/theme';
import { SaveDialog, ChangelogModal, HelpModal, AboutModal } from './toolbar/modals';
import { SettingsModal } from './toolbar/SettingsModal';
import { AppMenu } from './toolbar/AppMenu';
import { save } from '../../utils/commands';

export function Toolbar() {
  // Only the values the toolbar shows; actions through getState().
  const canUndo = useComponentStore((s) => s.historyIndex > 0);
  const canRedo = useComponentStore((s) => s.historyIndex < s.history.length - 1);
  const zoom = useCanvasStore((s) => s.zoom);
  const showGrid = useCanvasStore((s) => s.showGrid);
  const currentTheme = useThemeStore((s) => s.currentTheme);
  const darkMode = useThemeStore((s) => s.darkMode);
  const canvas = useCanvasStore.getState;
  const [exportOpen, setExportOpen] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isToolbarDocked, setIsToolbarDocked] = useState(() =>
    JSON.parse(localStorage.getItem('toolbar-docked') || 'false')
  );

  // Apply saved accent color on mount
  useEffect(() => {
    const preset = (localStorage.getItem('settings-accent-preset') as AccentPreset) || 'tuigreen';
    const custom = localStorage.getItem('settings-accent-custom') || '#4ade80';
    applyAccentColor(preset, custom);
  }, []);

  // Listen for toolbar dock state changes
  useEffect(() => {
    const handleDockedChange = () => {
      setIsToolbarDocked(JSON.parse(localStorage.getItem('toolbar-docked') || 'false'));
    };
    window.addEventListener('toolbar-docked-changed', handleDockedChange);
    return () => window.removeEventListener('toolbar-docked-changed', handleDockedChange);
  }, []);

  // The Save As dialog (Ctrl/Cmd+Shift+S, or Ctrl/Cmd+S with no open file)
  useEffect(() => {
    const handler = () => setSaveDialogOpen(true);
    window.addEventListener('open-save-dialog', handler);
    return () => window.removeEventListener('open-save-dialog', handler);
  }, []);

  // Listen for export trigger (e.g. from Cmd+E or app menu)
  useEffect(() => {
    const handler = () => setExportOpen(true);
    window.addEventListener('command-export', handler);
    return () => window.removeEventListener('command-export', handler);
  }, []);

  // Listen for about trigger from app menu
  useEffect(() => {
    const handler = () => setAboutOpen(true);
    window.addEventListener('command-about', handler);
    return () => window.removeEventListener('command-about', handler);
  }, []);

  // Listen for help trigger from app menu
  useEffect(() => {
    const handler = () => setHelpOpen(true);
    window.addEventListener('command-help', handler);
    return () => window.removeEventListener('command-help', handler);
  }, []);

  // Listen for changelog trigger
  useEffect(() => {
    const handler = () => setChangelogOpen(true);
    window.addEventListener('command-changelog', handler);
    return () => window.removeEventListener('command-changelog', handler);
  }, []);

  // Listen for settings trigger
  useEffect(() => {
    const handler = () => setSettingsOpen(true);
    window.addEventListener('command-settings', handler);
    return () => window.removeEventListener('command-settings', handler);
  }, []);

  return (
    <>
      <div className="h-14 px-4 flex items-center justify-between bg-background border-b border-border">
        {/* Left - Logo/Title */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-0.5">
            <img
              src={
                darkMode
                  ? `${import.meta.env.BASE_URL}logo-tui-studio_dark.svg`
                  : `${import.meta.env.BASE_URL}logo-tui-studio_light.svg`
              }
              alt="TUIStudio"
              className="w-7 h-7"
            />
            <AppMenu />
          </div>
          <div>
            <h1 className="text-sm font-semibold leading-none">TUIStudio</h1>
            <div className="text-[10px] text-muted-foreground mt-0.5">Terminal UI Design Tool</div>
          </div>
        </div>

        {/* Center - Tools */}
        <div className="flex items-center gap-2">
          {/* Component Toolbar (when docked) */}
          {isToolbarDocked && (
            <>
              <ComponentToolbar docked={true} />
              {/* Separator */}
              <div className="h-6 w-px bg-border" />
            </>
          )}

          {/* Undo/Redo */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => useComponentStore.getState().undo()}
              disabled={!canUndo}
              className="p-2 hover:bg-accent rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              title="Undo (Cmd+Z)"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => useComponentStore.getState().redo()}
              disabled={!canRedo}
              className="p-2 hover:bg-accent rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              title="Redo (Cmd+Shift+Z)"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Zoom */}
          <div className="flex items-center gap-1 bg-card rounded-lg px-1 py-0.5">
            <button
              onClick={() => canvas().setZoom(zoom - 0.25)}
              disabled={zoom <= 0.25}
              className="p-1.5 hover:bg-accent rounded-md disabled:opacity-30 transition-colors"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-[3.5rem] text-center text-xs font-medium px-1">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => canvas().setZoom(zoom + 0.25)}
              disabled={zoom >= 4}
              className="p-1.5 hover:bg-accent rounded-md disabled:opacity-30 transition-colors"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            onClick={() => canvas().resetView()}
            className="px-2.5 py-1.5 text-xs hover:bg-accent rounded-lg transition-colors"
            title="Reset View"
          >
            Reset
          </button>

          {/* Grid */}
          <button
            onClick={() => canvas().toggleGrid()}
            className={`p-2 hover:bg-accent rounded-lg transition-colors ${
              showGrid ? 'bg-accent' : ''
            }`}
            title="Toggle Grid"
          >
            <Grid3x3 className="w-4 h-4" />
          </button>

          {/* Theme Selector */}
          <div className="flex items-center gap-2 bg-card rounded-lg px-2.5 py-1.5">
            <Palette className="w-3.5 h-3.5 text-muted-foreground" />
            <select
              value={currentTheme}
              onChange={(e) => useThemeStore.getState().setTheme(e.target.value as ThemeName)}
              className="text-xs bg-transparent border-none outline-none cursor-pointer text-foreground"
              title="Color Theme"
            >
              {THEME_NAMES.map((theme) => (
                <option key={theme.value} value={theme.value} className="bg-card">
                  {theme.label}
                </option>
              ))}
            </select>
          </div>

          {/* Command Palette */}
          <button
            onClick={() => window.dispatchEvent(new Event('open-command-palette'))}
            className="p-2 hover:bg-accent rounded-lg transition-colors"
            title="Command Palette (Ctrl+P)"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>

        {/* Right - Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={save}
            className="px-3 py-2 text-sm hover:bg-accent rounded-lg flex items-center gap-2 transition-colors"
            title="Save (Ctrl/Cmd+S)"
          >
            <Save className="w-4 h-4" />
            <span className="font-medium">Save</span>
          </button>
        </div>
      </div>

      {/* Export Modal */}
      <ExportModal isOpen={exportOpen} onClose={() => setExportOpen(false)} />

      {/* Save Dialog */}
      {saveDialogOpen && <SaveDialog onClose={() => setSaveDialogOpen(false)} />}

      {/* About Modal */}
      {aboutOpen && <AboutModal onClose={() => setAboutOpen(false)} />}

      {/* Help Modal */}
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

      {/* Changelog Modal */}
      {changelogOpen && <ChangelogModal onClose={() => setChangelogOpen(false)} />}

      {/* Settings Modal */}
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </>
  );
}
