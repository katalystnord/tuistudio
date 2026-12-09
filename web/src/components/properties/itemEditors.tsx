// Editors for the item lists in a component's props: table, breadcrumb,
// list, menu and tree.

import { useState } from 'react';
import { ChevronRight, ChevronDown, Trash2 } from 'lucide-react';
import { NumericInput } from './LayoutEditor';
import { ColorPicker } from './ColorPicker';
import { GlyphPicker } from './TextContentEditor';

// Table Editor
export function TableEditor({
  columns,
  rows,
  onChange,
}: {
  columns: string[];
  rows: string[][];
  onChange: (columns: string[], rows: string[][]) => void;
}) {
  const insertColumnAfter = (ci: number) => {
    const newCols = [
      ...columns.slice(0, ci + 1),
      `Col ${columns.length + 1}`,
      ...columns.slice(ci + 1),
    ];
    const newRows = rows.map((r) => [...r.slice(0, ci + 1), '', ...r.slice(ci + 1)]);
    onChange(newCols, newRows);
  };
  const removeColumn = (ci: number) => {
    if (columns.length <= 1) return;
    const newCols = columns.filter((_, i) => i !== ci);
    const newRows = rows.map((r) => r.filter((_, i) => i !== ci));
    onChange(newCols, newRows);
  };
  const updateColumn = (ci: number, val: string) => {
    const newCols = [...columns];
    newCols[ci] = val;
    onChange(newCols, rows);
  };
  const addRow = () => {
    onChange(columns, [...rows, columns.map(() => '')]);
  };
  const removeRow = (ri: number) => {
    onChange(
      columns,
      rows.filter((_, i) => i !== ri)
    );
  };
  const updateCell = (ri: number, ci: number, val: string) => {
    const newRows = rows.map((r, i) => (i === ri ? r.map((c, j) => (j === ci ? val : c)) : r));
    onChange(columns, newRows);
  };

  const inputCls =
    'px-1 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none w-full min-w-0';

  return (
    <div className="space-y-2">
      {/* Column headers */}
      <div className="flex items-center gap-1 mb-0.5">
        <span className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1">
          Columns
        </span>
      </div>
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${columns.length}, 1fr) 20px` }}
      >
        {columns.map((col, ci) => (
          <input
            key={ci}
            value={col}
            onChange={(e) => updateColumn(ci, e.target.value)}
            className={inputCls + ' font-semibold'}
            placeholder={`Col ${ci + 1}`}
          />
        ))}
        <div />
        {columns.map((_, ci) => (
          <div key={ci} className="flex items-center justify-center gap-0.5">
            <button
              onClick={() => insertColumnAfter(ci)}
              className="text-[9px] px-1 py-0.5 text-primary hover:bg-primary/10 rounded leading-none"
            >
              +
            </button>
            <button
              onClick={() => removeColumn(ci)}
              disabled={columns.length <= 1}
              className="flex items-center justify-center text-muted-foreground hover:text-destructive disabled:opacity-30"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
        <div />
      </div>

      {/* Rows */}
      <div className="flex items-center gap-1">
        <span className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1">
          Rows
        </span>
        <button
          onClick={addRow}
          className="text-[10px] px-1.5 py-0.5 bg-primary/10 hover:bg-primary/20 text-primary rounded"
        >
          + Row
        </button>
      </div>
      <div className="space-y-1">
        {rows.map((row, ri) => (
          <div
            key={ri}
            className="grid gap-1 items-center"
            style={{ gridTemplateColumns: `repeat(${columns.length}, 1fr) 20px` }}
          >
            {columns.map((_, ci) => (
              <input
                key={ci}
                value={row[ci] ?? ''}
                onChange={(e) => updateCell(ri, ci, e.target.value)}
                className={inputCls}
                placeholder="—"
              />
            ))}
            <button
              onClick={() => removeRow(ri)}
              className="flex items-center justify-center text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
      {rows.length === 0 && (
        <p className="text-[10px] text-muted-foreground text-center py-1">No rows — click + Row</p>
      )}
    </div>
  );
}

// Breadcrumb Editor
export function BreadcrumbEditor({
  items,
  separator,
  onChange,
}: {
  items: any[];
  separator: string;
  onChange: (items: any[], separator: string) => void;
}) {
  const updateItem = (i: number, patch: object) => {
    const next = items.map((item, idx) => (idx === i ? { ...item, ...patch } : item));
    onChange(next, separator);
  };
  const addItem = () => {
    onChange([...items, { label: 'Item', icon: '' }], separator);
  };
  const removeItem = (i: number) => {
    onChange(
      items.filter((_, idx) => idx !== i),
      separator
    );
  };

  const inputCls =
    'px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none';

  return (
    <div className="space-y-2">
      {/* Separator */}
      <div className="flex items-center gap-2">
        <label className="text-[9px] text-muted-foreground uppercase tracking-wide w-16">
          Separator
        </label>
        <input
          value={separator}
          onChange={(e) => onChange(items, e.target.value)}
          className={inputCls + ' w-16 font-mono'}
          placeholder="/"
        />
        <GlyphPicker onInsert={(g) => onChange(items, g)} />
      </div>

      {/* Items */}
      <div className="flex items-center gap-1">
        <span className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1">
          Items
        </span>
        <button
          onClick={addItem}
          className="text-[10px] px-1.5 py-0.5 bg-primary/10 hover:bg-primary/20 text-primary rounded"
        >
          + Item
        </button>
      </div>
      <div className="space-y-1">
        {items.map((item: any, i: number) => {
          const d = typeof item === 'string' ? { label: item, icon: '' } : item;
          return (
            <div key={i} className="flex items-center gap-1">
              {/* Icon */}
              <input
                value={d.icon || ''}
                onChange={(e) => updateItem(i, { icon: e.target.value })}
                className={inputCls + ' w-8 text-center font-mono'}
                placeholder="⌂"
              />
              <GlyphPicker onInsert={(g) => updateItem(i, { icon: g })} />
              {/* Label */}
              <input
                value={d.label || ''}
                onChange={(e) => updateItem(i, { label: e.target.value })}
                className={inputCls + ' flex-1 min-w-0'}
                placeholder="Label"
              />
              <button
                onClick={() => removeItem(i)}
                className="text-muted-foreground hover:text-destructive flex-shrink-0"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// List Items Editor
export function ListItemsEditor({
  items,
  selectedIndex,
  onChange,
}: {
  items: any[];
  selectedIndex: number;
  onChange: (items: any[], selectedIndex: number) => void;
}) {
  const updateItem = (i: number, patch: object) => {
    onChange(
      items.map((item, idx) => (idx === i ? { ...item, ...patch } : item)),
      selectedIndex
    );
  };
  const addItem = () => {
    onChange([...items, { label: 'Item', icon: '•', hotkey: '' }], selectedIndex);
  };
  const removeItem = (i: number) => {
    const next = items.filter((_, idx) => idx !== i);
    onChange(next, Math.min(selectedIndex, Math.max(0, next.length - 1)));
  };

  const inputCls =
    'px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none';

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <span className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1">
          Items
        </span>
        <button
          onClick={addItem}
          className="text-[10px] px-1.5 py-0.5 bg-primary/10 hover:bg-primary/20 text-primary rounded"
        >
          + Item
        </button>
      </div>
      <div className="space-y-1">
        {items.map((item: any, i: number) => {
          const d = typeof item === 'string' ? { label: item, icon: '•', hotkey: '' } : item;
          return (
            <div key={i} className="flex items-center gap-1">
              <input
                value={d.icon || ''}
                onChange={(e) => updateItem(i, { icon: e.target.value })}
                className={inputCls + ' w-8 text-center font-mono'}
                placeholder="•"
              />
              <GlyphPicker onInsert={(g) => updateItem(i, { icon: g })} />
              <input
                value={d.label || ''}
                onChange={(e) => updateItem(i, { label: e.target.value })}
                className={inputCls + ' flex-1 min-w-0'}
                placeholder="Label"
              />
              <input
                value={d.hotkey || ''}
                onChange={(e) => updateItem(i, { hotkey: e.target.value })}
                className={inputCls + ' w-8 text-center font-mono'}
                placeholder="⌘K"
              />
              <button
                onClick={() => removeItem(i)}
                className="text-muted-foreground hover:text-destructive flex-shrink-0"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
      {items.length > 0 && (
        <div className="flex items-center gap-2">
          <label className="text-[9px] text-muted-foreground uppercase tracking-wide w-20">
            Selected
          </label>
          <NumericInput
            value={selectedIndex}
            onChange={(v) => onChange(items, Math.max(0, Math.min(items.length - 1, v)))}
            min={0}
            max={items.length - 1}
            className={inputCls + ' w-14'}
          />
        </div>
      )}
    </div>
  );
}

// Menu Items Editor
function normalizeMenuItem(item: any) {
  const base =
    typeof item === 'string'
      ? { label: item, icon: '', hotkey: '', separator: false }
      : { icon: '', hotkey: '', separator: false, ...item };
  if (!base.style) {
    if (base.variant === 'button') base.style = base.buttonStyle === 'filled' ? 'filled' : 'line';
    else base.style = 'plain';
  }
  return base;
}

function MenuItemRow({
  item,
  menuStyle,
  onUpdate,
  onRemove,
}: {
  item: any;
  menuStyle: 'plain' | 'line' | 'filled';
  onUpdate: (patch: object) => void;
  onRemove: () => void;
}) {
  const [colorsOpen, setColorsOpen] = useState(false);
  const d = normalizeMenuItem(item);
  const inputCls =
    'px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none';

  return (
    <div className="p-1.5 bg-accent/30 rounded space-y-1">
      {/* icon, label, hotkey, delete */}
      <div className="flex items-center gap-1">
        <input
          value={d.icon || ''}
          onChange={(e) => onUpdate({ icon: e.target.value })}
          className={inputCls + ' w-8 text-center font-mono'}
          placeholder="⌂"
        />
        <GlyphPicker onInsert={(g) => onUpdate({ icon: g })} />
        <input
          value={d.label || ''}
          onChange={(e) => onUpdate({ label: e.target.value })}
          className={inputCls + ' flex-1 min-w-0'}
          placeholder="Label"
        />
        <input
          value={d.hotkey || ''}
          onChange={(e) => onUpdate({ hotkey: e.target.value })}
          className={inputCls + ' w-10 font-mono'}
          placeholder="^K"
        />
        <button
          onClick={onRemove}
          className="text-muted-foreground hover:text-destructive flex-shrink-0"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
      {/* separator */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onUpdate({ separator: !d.separator })}
          className={`px-1.5 py-0.5 text-[9px] rounded border transition-colors ${d.separator ? 'border-primary text-primary' : 'border-border/50 text-muted-foreground hover:border-border'}`}
          title="Separator after this item"
        >
          ─┤ separator
        </button>
      </div>
      {/* Colors accordion */}
      <div className="pt-0.5">
        <button
          onClick={() => setColorsOpen((o) => !o)}
          className="flex items-center gap-1 w-full hover:bg-accent/50 rounded px-0.5 py-0.5 transition-colors"
        >
          {colorsOpen ? (
            <ChevronDown className="w-2.5 h-2.5 text-muted-foreground" />
          ) : (
            <ChevronRight className="w-2.5 h-2.5 text-muted-foreground" />
          )}
          <span className="text-[9px] font-semibold">Colors</span>
        </button>
        {colorsOpen && (
          <div className="space-y-1 pt-1 pl-0.5">
            {menuStyle === 'filled' ? (
              <>
                <ColorPicker
                  label="Normal · Background"
                  value={d.fillColor}
                  onChange={(c) => onUpdate({ fillColor: c })}
                />
                <ColorPicker
                  label="Normal · Text"
                  value={d.fillTextColor}
                  onChange={(c) => onUpdate({ fillTextColor: c })}
                />
                <ColorPicker
                  label="Selected · Background"
                  value={d.selectedFillColor}
                  onChange={(c) => onUpdate({ selectedFillColor: c })}
                />
                <ColorPicker
                  label="Selected · Text"
                  value={d.selectedFillTextColor}
                  onChange={(c) => onUpdate({ selectedFillTextColor: c })}
                />
              </>
            ) : (
              <>
                <ColorPicker
                  label="Normal · Text"
                  value={d.textColor}
                  onChange={(c) => onUpdate({ textColor: c })}
                />
                <ColorPicker
                  label="Selected · Text"
                  value={d.selectedTextColor}
                  onChange={(c) => onUpdate({ selectedTextColor: c })}
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function MenuItemsEditor({
  items,
  selectedIndex,
  menuStyle,
  onChange,
  onStyleChange,
}: {
  items: any[];
  selectedIndex: number;
  menuStyle: 'plain' | 'line' | 'filled';
  onChange: (items: any[], selectedIndex: number) => void;
  onStyleChange: (style: 'plain' | 'line' | 'filled') => void;
}) {
  const updateItem = (i: number, patch: object) => {
    onChange(
      items.map((item, idx) => (idx === i ? { ...normalizeMenuItem(item), ...patch } : item)),
      selectedIndex
    );
  };
  const addItem = () => {
    onChange([...items, { label: 'Item', icon: '', hotkey: '', separator: false }], selectedIndex);
  };
  const removeItem = (i: number) => {
    const next = items.filter((_, idx) => idx !== i);
    onChange(next, Math.min(selectedIndex, Math.max(0, next.length - 1)));
  };

  const inputCls =
    'px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none';

  return (
    <div className="space-y-2">
      {/* Global style selector */}
      <div className="flex items-center gap-2">
        <span className="text-[9px] text-muted-foreground uppercase tracking-wide flex-shrink-0">
          Style
        </span>
        <div className="flex bg-input rounded overflow-hidden border border-border/50">
          {(['plain', 'line', 'filled'] as const).map((s) => (
            <button
              key={s}
              onClick={() => onStyleChange(s)}
              className={`px-1.5 py-0.5 text-[9px] transition-colors ${menuStyle === s ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-1">
        <span className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1">
          Items
        </span>
        <button
          onClick={addItem}
          className="text-[10px] px-1.5 py-0.5 bg-primary/10 hover:bg-primary/20 text-primary rounded"
        >
          + Item
        </button>
      </div>
      <div className="space-y-1.5">
        {items.map((item: any, i: number) => (
          <MenuItemRow
            key={i}
            item={item}
            menuStyle={menuStyle}
            onUpdate={(patch) => updateItem(i, patch)}
            onRemove={() => removeItem(i)}
          />
        ))}
      </div>
      {items.length > 0 && (
        <div className="flex items-center gap-2">
          <label className="text-[9px] text-muted-foreground uppercase tracking-wide flex-shrink-0">
            Selected
          </label>
          <select
            value={selectedIndex}
            onChange={(e) => onChange(items, Number(e.target.value))}
            className={inputCls + ' flex-1 min-w-0'}
          >
            {items.map((item: any, i: number) => {
              const d = normalizeMenuItem(item);
              return (
                <option key={i} value={i}>
                  {d.label || `Item ${i + 1}`}
                </option>
              );
            })}
          </select>
        </div>
      )}
    </div>
  );
}

// Tree Items Editor Component
export function TreeItemsEditor({
  items,
  onChange,
  level,
}: {
  items: any[];
  onChange: (items: any[]) => void;
  level: number;
}) {
  const updateItem = (index: number, updates: any) => {
    const newItems = [...items];
    newItems[index] = { ...newItems[index], ...updates };
    onChange(newItems);
  };

  const removeItem = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  const addChild = (index: number) => {
    const newItems = [...items];
    const children = newItems[index].children || [];
    newItems[index] = {
      ...newItems[index],
      children: [...children, { label: 'Sub-Item', children: [] }],
    };
    onChange(newItems);
  };

  return (
    <div className="space-y-1">
      {items.map((item, index) => {
        const itemData = typeof item === 'string' ? { label: item, children: [] } : item;
        const hasChildren = itemData.children && itemData.children.length > 0;
        const isLast = index === items.length - 1;

        return (
          <div key={index} style={{ paddingLeft: `${level * 12}px` }}>
            <div className="flex items-center gap-1">
              <span className="font-mono text-[10px] text-muted-foreground select-none w-4 shrink-0">
                {isLast ? '╰╼' : '├╼'}
              </span>
              <input
                type="text"
                value={itemData.label || ''}
                onChange={(e) => updateItem(index, { label: e.target.value })}
                className="flex-1 min-w-0 px-2 py-1 bg-secondary border border-border rounded text-xs"
              />
              <button
                onClick={() => addChild(index)}
                className="px-1.5 py-1 bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground rounded text-[10px] font-mono shrink-0"
                title="Add sub-item"
              >
                +╼
              </button>
              <button
                onClick={() => removeItem(index)}
                className="px-1.5 py-1 bg-secondary hover:bg-destructive/10 text-muted-foreground hover:text-destructive rounded shrink-0"
                title="Remove"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>

            {hasChildren && (
              <TreeItemsEditor
                items={itemData.children}
                onChange={(newChildren) => updateItem(index, { children: newChildren })}
                level={level + 1}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
