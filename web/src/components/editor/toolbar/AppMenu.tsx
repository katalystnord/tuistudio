// The app menu: the dropdown next to the logo.

import { useState, useEffect, useRef } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { openTuiFile } from '../../../utils/fileOps';
import { copySelection, paste, save, saveAs } from '../../../utils/commands';

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
const mod = isMac ? '⌘' : 'Ctrl+';

export function AppMenu() {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
        setHovered(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const close = () => {
    setOpen(false);
    setHovered(null);
  };

  const dispatch = (event: string) => {
    close();
    window.dispatchEvent(new Event(event));
  };

  const groups: Array<
    Array<{
      label: string;
      shortcut?: string;
      action?: () => void;
      submenu?: Array<{ label: string; shortcut?: string; action: () => void }>;
    }>
  > = [
    [
      {
        label: 'Command Palette',
        shortcut: `${mod}P`,
        action: () => dispatch('open-command-palette'),
      },
    ],
    [
      {
        label: 'File',
        submenu: [
          {
            label: 'Open',
            shortcut: `${mod}O`,
            action: () => {
              close();
              openTuiFile();
            },
          },
          {
            label: 'Save',
            shortcut: `${mod}S`,
            action: () => {
              close();
              save();
            },
          },
          {
            label: 'Save As…',
            shortcut: `${mod}⇧S`,
            action: () => {
              close();
              saveAs();
            },
          },
          { label: 'Export', shortcut: `${mod}E`, action: () => dispatch('command-export') },
        ],
      },
      {
        label: 'Edit',
        submenu: [
          {
            label: 'Copy',
            shortcut: `${mod}C`,
            action: () => {
              close();
              copySelection();
            },
          },
          {
            label: 'Paste',
            shortcut: `${mod}V`,
            action: () => {
              close();
              paste();
            },
          },
        ],
      },
    ],
    [{ label: 'Settings', shortcut: `${mod}K`, action: () => dispatch('command-settings') }],
    [
      {
        label: 'Help',
        submenu: [
          {
            label: 'Keyboard Shortcuts',
            shortcut: `${mod}?`,
            action: () => dispatch('command-help'),
          },
          { label: 'Changelog', action: () => dispatch('command-changelog') },
          { label: 'About', action: () => dispatch('command-about') },
        ],
      },
    ],
  ];

  return (
    <div className="relative" ref={menuRef}>
      {/* Trigger */}
      <button
        onClick={() => {
          setOpen((o) => !o);
          setHovered(null);
        }}
        className={`flex items-center p-1 rounded transition-colors ${open ? 'bg-accent' : 'hover:bg-accent'}`}
        title="Menu"
      >
        <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute top-full left-0 mt-1 w-56 bg-popover border border-border rounded-lg shadow-2xl py-1 z-50 text-sm">
          {groups.map((group, gi) => (
            <div key={gi}>
              {gi > 0 && <div className="my-1 border-t border-border/40" />}
              {group.map((item) =>
                item.submenu ? (
                  <div
                    key={item.label}
                    className="relative"
                    onMouseEnter={() => setHovered(item.label)}
                    onMouseLeave={() => setHovered(null)}
                  >
                    <div
                      className={`flex items-center justify-between px-3 py-1.5 cursor-default transition-colors ${hovered === item.label ? 'bg-accent' : 'hover:bg-accent'}`}
                    >
                      <span>{item.label}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                    </div>
                    {hovered === item.label && (
                      <div className="absolute left-full top-0 w-48 bg-popover border border-border rounded-lg shadow-2xl py-1 z-50">
                        {item.submenu.map((sub) => (
                          <button
                            key={sub.label}
                            onClick={sub.action}
                            className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-accent transition-colors text-left"
                          >
                            <span>{sub.label}</span>
                            {sub.shortcut && (
                              <span className="text-xs text-muted-foreground">{sub.shortcut}</span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    key={item.label}
                    onClick={item.action}
                    className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-accent transition-colors text-left"
                  >
                    <span>{item.label}</span>
                    {item.shortcut && (
                      <span className="text-xs text-muted-foreground">{item.shortcut}</span>
                    )}
                  </button>
                )
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
