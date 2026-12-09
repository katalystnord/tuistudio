// Compact Figma-style property panel with collapsible sections. It shows the
// first selected component; edits go to every selected one (edit.ts).

import { useState } from 'react';
import { Trash2, Copy } from 'lucide-react';
import { useSelectionStore, useComponentStore } from '../../stores';
import type { ComponentNode } from '../../types';
import { LayoutEditor } from './LayoutEditor';
import { EditTargets, useEdit } from './edit';
import { StyleEditor } from './StyleEditor';
import { Section } from './Section';
import { ComponentProps } from './ComponentProps';

export function PropertyPanel() {
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const components = useComponentStore((s) => s.components);
  const [activeTab, setActiveTab] = useState<'visual' | 'content'>('visual');

  const selected = [...selectedIds]
    .map((id) => components.get(id))
    .filter((c): c is ComponentNode => c !== undefined);
  // The panel shows the first; an edit applies to every selected component
  // (in Content, to those of the same type).
  const selectedComponent = selected[0];

  if (!selectedComponent) {
    return (
      <div className="p-3">
        <div className="text-center text-xs text-muted-foreground py-8">Select a component</div>
      </div>
    );
  }

  const allIds = selected.map((c) => c.id);
  const sameType = selected.filter((c) => c.type === selectedComponent.type).map((c) => c.id);
  const unlocked = selected.filter((c) => !c.locked && c.id !== 'root').map((c) => c.id);

  const duplicate = () => {
    const store = useComponentStore.getState();
    const copies: string[] = [];
    store.batch(() => {
      for (const id of allIds) {
        const copy = store.duplicateComponent(id);
        if (copy) copies.push(copy);
      }
    });
    if (copies.length > 0) useSelectionStore.getState().selectMultiple(copies);
  };

  const remove = () => {
    if (unlocked.length === 0) return;
    useComponentStore.getState().removeComponents(unlocked);
    useSelectionStore.getState().clearSelection();
  };

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Header */}
      <div className="px-3 py-2 border-b border-border/30 flex items-center justify-between">
        <div className="text-[11px] font-semibold truncate">
          {selectedComponent.name}
          {selected.length > 1 && (
            <span className="font-normal text-muted-foreground">
              {' '}
              and {selected.length - 1} more
            </span>
          )}
        </div>
        <div className="flex gap-0.5">
          <button
            onClick={duplicate}
            className="p-1 hover:bg-accent rounded transition-colors"
            title="Duplicate"
          >
            <Copy className="w-3 h-3" />
          </button>
          <button
            onClick={remove}
            disabled={unlocked.length === 0}
            className="p-1 hover:bg-destructive/10 text-destructive rounded transition-colors disabled:opacity-40 disabled:pointer-events-none"
            title={unlocked.length === 0 ? 'Locked' : 'Delete'}
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border/30">
        <button
          onClick={() => setActiveTab('visual')}
          className={`flex-1 px-3 py-1.5 text-[11px] font-medium transition-colors ${
            activeTab === 'visual'
              ? 'text-foreground border-b-2 border-primary'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Visual
        </button>
        <button
          onClick={() => setActiveTab('content')}
          className={`flex-1 px-3 py-1.5 text-[11px] font-medium transition-colors ${
            activeTab === 'content'
              ? 'text-foreground border-b-2 border-primary'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Content
        </button>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'visual' ? (
          <EditTargets.Provider value={allIds}>
            <VisualProperties component={selectedComponent} />
          </EditTargets.Provider>
        ) : (
          <EditTargets.Provider value={sameType}>
            {sameType.length < selected.length && (
              <p className="px-3 pt-2 text-[10px] text-muted-foreground">
                Edits here apply to the {sameType.length} selected {selectedComponent.type}
                {sameType.length === 1 ? '' : 's'}.
              </p>
            )}
            <ContentProperties component={selectedComponent} />
          </EditTargets.Provider>
        )}
      </div>
    </div>
  );
}

// Visual properties tab (dimensions, layout, appearance)
function VisualProperties({ component }: { component: ComponentNode }) {
  const edit = useEdit(component);

  return (
    <>
      {/* Dimensions Section */}
      <Section title="Dimensions" defaultOpen={true}>
        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <label className="text-[9px] text-muted-foreground block mb-0.5 uppercase tracking-wide">
              W
            </label>
            <input
              type="text"
              value={component.props.width ?? 'auto'}
              onChange={(e) => {
                const v = e.target.value;
                edit.props({
                  width: v === 'auto' || v === '' ? 'auto' : isNaN(Number(v)) ? 'auto' : Number(v),
                });
              }}
              className="w-full px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[9px] text-muted-foreground block mb-0.5 uppercase tracking-wide">
              H
            </label>
            <input
              type="text"
              value={component.props.height ?? 'auto'}
              onChange={(e) => {
                const v = e.target.value;
                edit.props({
                  height: v === 'auto' || v === '' ? 'auto' : isNaN(Number(v)) ? 'auto' : Number(v),
                });
              }}
              className="w-full px-1.5 py-0.5 bg-input border border-border/50 rounded text-[11px] focus:border-primary focus:outline-none"
            />
          </div>
        </div>
      </Section>

      {/* Layout Section */}
      <Section title="Layout" defaultOpen={true}>
        <LayoutEditor component={component} />
      </Section>

      {/* Appearance Section */}
      <Section title="Appearance" defaultOpen={true}>
        <StyleEditor component={component} />
      </Section>
    </>
  );
}

// Content properties tab (component-specific content)
function ContentProperties({ component }: { component: ComponentNode }) {
  if (!component) {
    return <div className="p-3 text-muted-foreground">No component selected</div>;
  }

  return (
    <div className="p-3">
      <ComponentProps component={component} />
    </div>
  );
}
