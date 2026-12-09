// The Content tab: each component type's own properties.

import type { ComponentNode } from '../../types';
import { Trash2 } from 'lucide-react';
import { NumericInput } from './LayoutEditor';
import { useEdit } from './edit';
import { TextContentEditor, GlyphPicker } from './TextContentEditor';
import {
  TableEditor,
  BreadcrumbEditor,
  ListItemsEditor,
  MenuItemsEditor,
  TreeItemsEditor,
} from './itemEditors';

// Component-specific properties in compact format
export function ComponentProps({ component }: { component: ComponentNode }) {
  const edit = useEdit(component);

  return (
    <div className="space-y-3">
      {/* Text Content */}
      {component.type === 'Text' && <TextContentEditor component={component} />}

      {/* Button Properties */}
      {component.type === 'Button' && (
        <>
          <div>
            <label className="text-[9px] text-muted-foreground block mb-0.5 uppercase tracking-wide">
              Label
            </label>
            <input
              type="text"
              value={(component.props.label as string) || ''}
              onChange={(e) => edit.props({ label: e.target.value })}
              className="w-full px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              id="iconLeftEnabled"
              checked={(component.props.iconLeftEnabled as boolean) || false}
              onChange={(e) => edit.props({ iconLeftEnabled: e.target.checked })}
              className="w-3 h-3"
            />
            <label
              htmlFor="iconLeftEnabled"
              className="text-[9px] text-muted-foreground uppercase tracking-wide"
            >
              Left Icon
            </label>
            <input
              type="text"
              value={(component.props.iconLeft as string) || ''}
              onChange={(e) => edit.props({ iconLeft: e.target.value })}
              disabled={!component.props.iconLeftEnabled}
              className="flex-1 px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none disabled:opacity-50"
              placeholder="+"
            />
            <div
              className={!component.props.iconLeftEnabled ? 'opacity-50 pointer-events-none' : ''}
            >
              <GlyphPicker onInsert={(g) => edit.props({ iconLeft: g })} />
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              id="iconRightEnabled"
              checked={(component.props.iconRightEnabled as boolean) || false}
              onChange={(e) => edit.props({ iconRightEnabled: e.target.checked })}
              className="w-3 h-3"
            />
            <label
              htmlFor="iconRightEnabled"
              className="text-[9px] text-muted-foreground uppercase tracking-wide"
            >
              Right Icon
            </label>
            <input
              type="text"
              value={(component.props.iconRight as string) || ''}
              onChange={(e) => edit.props({ iconRight: e.target.value })}
              disabled={!component.props.iconRightEnabled}
              className="flex-1 px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none disabled:opacity-50"
              placeholder="→"
            />
            <div
              className={!component.props.iconRightEnabled ? 'opacity-50 pointer-events-none' : ''}
            >
              <GlyphPicker onInsert={(g) => edit.props({ iconRight: g })} />
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              id="separated"
              checked={(component.props.separated as boolean) || false}
              onChange={(e) => edit.props({ separated: e.target.checked })}
              className="w-3 h-3"
            />
            <label
              htmlFor="separated"
              className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1"
            >
              Separated (│)
            </label>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              id="disabled"
              checked={(component.props.disabled as boolean) || false}
              onChange={(e) => edit.props({ disabled: e.target.checked })}
              className="w-3 h-3"
            />
            <label
              htmlFor="disabled"
              className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1"
            >
              Disabled
            </label>
          </div>
        </>
      )}

      {/* TextInput Placeholder */}
      {component.type === 'TextInput' && (
        <div>
          <label className="text-[9px] text-muted-foreground block mb-0.5 uppercase tracking-wide">
            Placeholder
          </label>
          <input
            type="text"
            value={(component.props.placeholder as string) || ''}
            onChange={(e) => edit.props({ placeholder: e.target.value })}
            className="w-full px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none"
          />
        </div>
      )}

      {/* Checkbox Properties */}
      {component.type === 'Checkbox' && (
        <>
          <div>
            <label className="text-[9px] text-muted-foreground block mb-0.5 uppercase tracking-wide">
              Label
            </label>
            <input
              type="text"
              value={(component.props.label as string) || ''}
              onChange={(e) => edit.props({ label: e.target.value })}
              className="w-full px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={(component.props.checked as boolean) || false}
              onChange={(e) => edit.props({ checked: e.target.checked })}
              className="w-3 h-3"
            />
            <span className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1">
              Checked
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={component.props.showBrackets !== false}
              onChange={(e) => edit.props({ showBrackets: e.target.checked })}
              className="w-3 h-3"
            />
            <span className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1">
              Show brackets [ ]
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] text-muted-foreground uppercase tracking-wide w-16">
              Checked
            </span>
            <input
              type="text"
              value={(component.props.checkedIcon as string) || '✓'}
              onChange={(e) => edit.props({ checkedIcon: e.target.value })}
              className="w-8 px-1 py-0.5 bg-input border border-border/50 rounded text-[11px] text-center font-mono focus:border-primary focus:outline-none"
            />
            <GlyphPicker onInsert={(g) => edit.props({ checkedIcon: g })} />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] text-muted-foreground uppercase tracking-wide w-16">
              Unchecked
            </span>
            <input
              type="text"
              value={(component.props.uncheckedIcon as string) || ' '}
              onChange={(e) => edit.props({ uncheckedIcon: e.target.value })}
              className="w-8 px-1 py-0.5 bg-input border border-border/50 rounded text-[11px] text-center font-mono focus:border-primary focus:outline-none"
            />
            <GlyphPicker onInsert={(g) => edit.props({ uncheckedIcon: g })} />
          </div>
        </>
      )}

      {/* Radio Properties */}
      {component.type === 'Radio' && (
        <>
          <div>
            <label className="text-[9px] text-muted-foreground block mb-0.5 uppercase tracking-wide">
              Label
            </label>
            <input
              type="text"
              value={(component.props.label as string) || ''}
              onChange={(e) => edit.props({ label: e.target.value })}
              className="w-full px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={(component.props.checked as boolean) || false}
              onChange={(e) => edit.props({ checked: e.target.checked })}
              className="w-3 h-3"
            />
            <span className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1">
              Selected
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={component.props.showBrackets !== false}
              onChange={(e) => edit.props({ showBrackets: e.target.checked })}
              className="w-3 h-3"
            />
            <span className="text-[9px] text-muted-foreground uppercase tracking-wide flex-1">
              Show brackets ( )
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] text-muted-foreground uppercase tracking-wide w-16">
              Selected
            </span>
            <input
              type="text"
              value={(component.props.selectedIcon as string) || '●'}
              onChange={(e) => edit.props({ selectedIcon: e.target.value })}
              className="w-8 px-1 py-0.5 bg-input border border-border/50 rounded text-[11px] text-center font-mono focus:border-primary focus:outline-none"
            />
            <GlyphPicker onInsert={(g) => edit.props({ selectedIcon: g })} />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] text-muted-foreground uppercase tracking-wide w-16">
              Unselected
            </span>
            <input
              type="text"
              value={(component.props.unselectedIcon as string) || '○'}
              onChange={(e) => edit.props({ unselectedIcon: e.target.value })}
              className="w-8 px-1 py-0.5 bg-input border border-border/50 rounded text-[11px] text-center font-mono focus:border-primary focus:outline-none"
            />
            <GlyphPicker onInsert={(g) => edit.props({ unselectedIcon: g })} />
          </div>
        </>
      )}

      {/* ProgressBar Properties */}
      {component.type === 'ProgressBar' && (
        <>
          <div>
            <label className="text-[9px] text-muted-foreground block mb-0.5 uppercase tracking-wide">
              Value
            </label>
            <NumericInput
              value={(component.props.value as number) ?? 0}
              onChange={(v) => edit.props({ value: v })}
              min={0}
              className="w-full px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[9px] text-muted-foreground block mb-0.5 uppercase tracking-wide">
              Max
            </label>
            <NumericInput
              value={(component.props.max as number) ?? 100}
              onChange={(v) => edit.props({ max: v })}
              min={1}
              className="w-full px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none"
            />
          </div>
        </>
      )}

      {/* Select Properties */}
      {component.type === 'Select' && (
        <>
          <div>
            <label className="text-[9px] text-muted-foreground block mb-0.5 uppercase tracking-wide">
              Value
            </label>
            <input
              type="text"
              value={(component.props.value as string) || ''}
              onChange={(e) => edit.props({ value: e.target.value })}
              className="w-full px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[9px] text-muted-foreground block mb-0.5 uppercase tracking-wide">
              Options (one per line)
            </label>
            <textarea
              value={
                Array.isArray(component.props.options)
                  ? (component.props.options as string[]).join('\n')
                  : ''
              }
              onChange={(e) =>
                edit.props({
                  options: e.target.value.split('\n').filter((s) => s.trim()),
                })
              }
              rows={5}
              placeholder="Option 1&#10;Option 2&#10;Option 3"
              className="w-full px-2 py-1 bg-input border border-border/50 rounded text-[11px] font-mono resize-none focus:border-primary focus:outline-none"
            />
          </div>
        </>
      )}

      {/* Table Properties */}
      {component.type === 'Table' && (
        <TableEditor
          columns={(component.props.columns as string[]) || ['Column 1', 'Column 2']}
          rows={(component.props.rows as string[][]) || []}
          onChange={(columns, rows) => edit.props({ columns, rows })}
        />
      )}

      {/* List Properties */}
      {component.type === 'List' && (
        <ListItemsEditor
          items={(component.props.items as any[]) || []}
          selectedIndex={(component.props.selectedIndex as number) || 0}
          onChange={(items, selectedIndex) => edit.props({ items, selectedIndex })}
        />
      )}

      {/* Menu Properties */}
      {component.type === 'Menu' && (
        <MenuItemsEditor
          items={(component.props.items as any[]) || []}
          selectedIndex={(component.props.selectedIndex as number) || 0}
          menuStyle={
            ((component.props.menuStyle as string) || 'plain') as 'plain' | 'line' | 'filled'
          }
          onChange={(items, selectedIndex) => edit.props({ items, selectedIndex })}
          onStyleChange={(style) => edit.props({ menuStyle: style })}
        />
      )}

      {/* Breadcrumb Properties */}
      {component.type === 'Breadcrumb' && (
        <BreadcrumbEditor
          items={(component.props.items as any[]) || []}
          separator={(component.props.separator as string) || '/'}
          onChange={(items, separator) => edit.props({ items, separator })}
        />
      )}

      {/* Tabs Properties */}
      {component.type === 'Tabs' && (
        <div className="space-y-3">
          <label className="text-xs font-medium mb-1.5 block">Tabs</label>
          {Array.isArray(component.props.tabs) &&
            (component.props.tabs as any[]).map((tab, index) => {
              const tabData =
                typeof tab === 'string' ? { label: tab, icon: '', status: false, hotkey: '' } : tab;

              return (
                <div key={index} className="p-2 bg-accent/50 rounded space-y-2">
                  <div className="flex gap-2 items-center">
                    <input
                      type="text"
                      value={tabData.label || ''}
                      onChange={(e) => {
                        const newTabs = [...(component.props.tabs as any[])];
                        newTabs[index] = { ...tabData, label: e.target.value };
                        edit.props({ tabs: newTabs });
                      }}
                      className="flex-1 px-2 py-1 bg-secondary border border-border rounded text-xs"
                      placeholder="Label"
                    />
                    <button
                      onClick={() => {
                        const newTabs = (component.props.tabs as any[]).filter(
                          (_, i) => i !== index
                        );
                        const activeTab = component.props.activeTab as number;
                        const newActiveTab =
                          activeTab >= newTabs.length ? Math.max(0, newTabs.length - 1) : activeTab;
                        edit.props({
                          tabs: newTabs,
                          activeTab: newActiveTab,
                        });
                      }}
                      className="px-2 py-1 bg-secondary hover:bg-destructive/10 text-muted-foreground hover:text-destructive rounded transition-colors"
                      title="Remove tab"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <label className="text-[10px] text-muted-foreground mb-1 block">Icon</label>
                      <input
                        type="text"
                        value={tabData.icon || ''}
                        onChange={(e) => {
                          const newTabs = [...(component.props.tabs as any[])];
                          newTabs[index] = { ...tabData, icon: e.target.value };
                          edit.props({ tabs: newTabs });
                        }}
                        maxLength={3}
                        className="w-full px-1.5 py-0.5 bg-secondary border border-border rounded text-xs text-center"
                        placeholder="⌂"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] text-muted-foreground mb-1 block">Status</label>
                      <div className="flex items-center justify-center h-6">
                        <input
                          type="checkbox"
                          checked={tabData.status || false}
                          onChange={(e) => {
                            const newTabs = [...(component.props.tabs as any[])];
                            newTabs[index] = { ...tabData, status: e.target.checked };
                            edit.props({ tabs: newTabs });
                          }}
                          className="w-3.5 h-3.5"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] text-muted-foreground mb-1 block">Hotkey</label>
                      <input
                        type="text"
                        value={tabData.hotkey || ''}
                        onChange={(e) => {
                          const newTabs = [...(component.props.tabs as any[])];
                          newTabs[index] = { ...tabData, hotkey: e.target.value };
                          edit.props({ tabs: newTabs });
                        }}
                        className="w-full px-1.5 py-0.5 bg-secondary border border-border rounded text-xs text-center font-mono"
                        placeholder="^1"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          <button
            onClick={() => {
              const currentTabs = (component.props.tabs as any[]) || [];
              const newTabs = [
                ...currentTabs,
                { label: `Tab ${currentTabs.length + 1}`, icon: '', status: false, hotkey: '' },
              ];
              edit.props({ tabs: newTabs });
            }}
            className="w-full px-2 py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded text-xs"
          >
            + Add Tab
          </button>
          <div>
            <label className="text-xs font-medium mb-1.5 block">Active Tab</label>
            <select
              value={(component.props.activeTab as number) || 0}
              onChange={(e) =>
                edit.props({
                  activeTab: parseInt(e.target.value),
                })
              }
              className="w-full px-2 py-1.5 bg-secondary border border-border rounded text-xs"
            >
              {Array.isArray(component.props.tabs) &&
                (component.props.tabs as any[]).map((tab, index) => {
                  const label = typeof tab === 'string' ? tab : tab.label || `Tab ${index + 1}`;
                  return (
                    <option key={index} value={index}>
                      {label}
                    </option>
                  );
                })}
            </select>
          </div>
        </div>
      )}

      {/* Tree Properties */}
      {component.type === 'Tree' && (
        <div className="space-y-3">
          <TreeItemsEditor
            items={(component.props.items as any[]) || []}
            onChange={(newItems) => {
              edit.props({ items: newItems });
            }}
            level={0}
          />
          <button
            onClick={() => {
              const currentItems = (component.props.items as any[]) || [];
              edit.props({
                items: [...currentItems, { label: 'Item', children: [] }],
              });
            }}
            className="w-full px-2 py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded text-xs"
          >
            + Add Item
          </button>
        </div>
      )}
    </div>
  );
}
