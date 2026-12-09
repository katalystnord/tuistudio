// A Text's content, with the glyph picker.

import type { ComponentNode } from '../../types';
import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import { useEdit } from './edit';

export function TextContentEditor({ component }: { component: ComponentNode }) {
  const edit = useEdit(component);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const align = (component.props.align as string) || 'left';

  const insertGlyph = (glyph: string) => {
    const el = textareaRef.current;
    const current = (component.props.content as string) || '';
    if (el) {
      const start = el.selectionStart ?? current.length;
      const end = el.selectionEnd ?? current.length;
      const next = current.slice(0, start) + glyph + current.slice(end);
      edit.props({ content: next });
      // Restore cursor after React re-render
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + glyph.length;
        el.focus();
      });
    } else {
      edit.props({ content: current + glyph });
    }
  };

  return (
    <div className="space-y-1.5">
      {/* Alignment */}
      <div className="flex items-center justify-between">
        <label className="text-[9px] text-muted-foreground uppercase tracking-wide">Align</label>
        <div className="flex gap-0.5 bg-input border border-border/50 rounded p-0.5">
          {(['left', 'center', 'right'] as const).map((a) => {
            const Icon = a === 'left' ? AlignLeft : a === 'center' ? AlignCenter : AlignRight;
            return (
              <button
                key={a}
                onClick={() => edit.props({ align: a })}
                className={`p-1 rounded transition-colors ${align === a ? 'bg-primary text-primary-foreground' : 'hover:bg-accent text-muted-foreground'}`}
                title={a.charAt(0).toUpperCase() + a.slice(1)}
              >
                <Icon className="w-3 h-3" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Content */}
      <div>
        <div className="flex items-center justify-between mb-0.5">
          <label className="text-[9px] text-muted-foreground uppercase tracking-wide">
            Content
          </label>
          <GlyphPicker onInsert={insertGlyph} />
        </div>
        <textarea
          ref={textareaRef}
          value={(component.props.content as string) || ''}
          onChange={(e) => edit.props({ content: e.target.value })}
          rows={3}
          className="w-full px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] font-mono resize-none focus:border-primary focus:outline-none"
        />
      </div>
    </div>
  );
}

const GLYPHS: { name: string; chars: string[] }[] = [
  { name: 'Dots', chars: ['●', '○', '◉', '◎', '◆', '◇', '▪', '□', '■', '▫', '▬', '▮'] },
  {
    name: 'Arrows',
    chars: ['→', '←', '↑', '↓', '↗', '↘', '↙', '↖', '▶', '◀', '▲', '▼', '⇒', '⇐', '⟹', '⟸'],
  },
  {
    name: 'Box',
    chars: [
      '─',
      '│',
      '┌',
      '┐',
      '└',
      '┘',
      '├',
      '┤',
      '┬',
      '┴',
      '┼',
      '═',
      '║',
      '╔',
      '╗',
      '╚',
      '╝',
      '╠',
      '╣',
      '╦',
      '╩',
      '╬',
    ],
  },
  { name: 'Blocks', chars: ['░', '▒', '▓', '█', '▁', '▂', '▃', '▄', '▅', '▆', '▇', '▉'] },
  { name: 'Status', chars: ['✓', '✗', '✕', '⚠', 'ℹ', '★', '☆', '✦', '⊕', '⊗', '⊘', '⊙', '⬤'] },
  { name: 'Math', chars: ['±', '×', '÷', '≤', '≥', '≠', '∞', 'π', '√', '∑', '∂', '∆'] },
];

export function GlyphPicker({ onInsert }: { onInsert: (glyph: string) => void }) {
  const [open, setOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0 });

  useEffect(() => {
    if (!open) return;
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) setPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
    const close = (e: MouseEvent) => {
      const inTrigger = buttonRef.current
        ?.closest('[data-glyph-picker]')
        ?.contains(e.target as Node);
      const inDropdown = dropdownRef.current?.contains(e.target as Node);
      if (!inTrigger && !inDropdown) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div data-glyph-picker>
      <button
        ref={buttonRef}
        onClick={() => setOpen((o) => !o)}
        className="px-1.5 py-0.5 text-[10px] bg-input border border-border/50 rounded hover:bg-accent transition-colors font-mono"
        title="Insert glyph"
      >
        Ω
      </button>
      {open &&
        createPortal(
          <div
            ref={dropdownRef}
            className="fixed w-56 bg-popover border border-border rounded-lg shadow-lg"
            style={{ top: pos.top, right: pos.right, zIndex: 9999 }}
          >
            {/* Category tabs */}
            <div className="flex flex-wrap gap-0.5 p-1.5 border-b border-border/50">
              {GLYPHS.map((cat, i) => (
                <button
                  key={cat.name}
                  onClick={() => setActiveCategory(i)}
                  className={`px-1.5 py-0.5 text-[9px] rounded transition-colors ${
                    activeCategory === i
                      ? 'bg-primary text-primary-foreground'
                      : 'hover:bg-accent text-muted-foreground'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
            {/* Glyph grid */}
            <div className="grid grid-cols-8 gap-0.5 p-1.5">
              {GLYPHS[activeCategory].chars.map((g) => (
                <button
                  key={g}
                  onClick={() => {
                    onInsert(g);
                    setOpen(false);
                  }}
                  className="w-6 h-6 flex items-center justify-center text-sm font-mono hover:bg-accent rounded transition-colors"
                  title={`U+${g.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0')}`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
