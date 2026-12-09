# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

TUIStudio is a Figma-like visual editor for Terminal User Interfaces (TUIs). It lets developers design terminal UIs visually and export them as code for multiple frameworks (OpenTUI, Ink, BubbleTea, Blessed, Textual and Ratatui).

## Commands

```bash
npm run dev       # Start Vite dev server with hot reload
npm run build     # TypeScript compile + Vite production build (tsc -b && vite build)
npm run lint      # ESLint
npm run preview   # Preview production build locally
npm test          # Vitest: tests/ (the layout engine's rules and golden boxes)
node scripts/screenshot-designs.mjs <dir> <design.tui>...   # PNGs, needs npm run dev
```

Tests live in `tests/`, outside `src/`, so the app's `tsc -b` does not compile
them. A new rule needs a test that fails when the rule is broken on purpose.

## Architecture

### State Management (Zustand stores in `src/stores/`)

- **componentStore.ts**: The core store. Manages the component tree (`ComponentNode[]`), history/undo-redo, and all tree mutations (add, remove, update, move, duplicate).
- **canvasStore.ts**: Viewport state: zoom, pan, grid settings, canvas dimensions.
- **selectionStore.ts**: Multi-selection (selected, hovered, focused component IDs).
- **themeStore.ts**: TUI color theme for rendering.

### Data Flow

1. User actions mutate `componentStore` (the source of truth).
2. `LayoutEngine` (`src/utils/layout/engine.ts`) computes positions/sizes from the component tree + canvas dimensions.
3. `Canvas.tsx` renders the computed layout using the ANSI rendering system.
4. `PropertyPanel.tsx` reads/writes the selected component's props via `componentStore`.

### Layout Engine (`src/utils/layout/`)

- `engine.ts`: Orchestrates layout calculation; dispatches to flexbox, grid, or absolute sub-engines.
- `flexbox.ts` / `grid.ts` / `absolute.ts`: Individual layout algorithm implementations.
- `autosize.ts`: natural (`auto`) sizes; `node.ts`: reading props, padding (per
  side) and border sides; `measure.ts`: text width in terminal columns and wrap.
- The rules (2026-12-09, listed at the top of `engine.ts`): auto and unset sizes
  are natural, children sit inside the parent's border, `align: stretch`
  stretches, per-side padding counts, a size the parent resolved is final, a
  Text's height follows its wrapped lines, text is measured in terminal columns.
  `tests/layout/layout.test.ts` has one test per rule and checks every box of
  the sample designs in `tests/layout/designs/` against `fixed-golden.json`,
  computed by the Rust rewrite's engine, which proved the same rules.

### Design model checks (`src/model/`)

- `catalog.ts`: the component catalogue (types, props, value shapes, allowed
  keys, container rule), derived from `COMPONENT_LIBRARY` where it can be.
- `schema.ts`: the strict `.tui` v1 JSON Schema, committed as
  `schema/tui-v1.schema.json` (rewrite with `UPDATE_SCHEMA=1 npx vitest run
  tests/model`). Strict for writing; loading stays lenient.
- `lint.ts`: problems named by component and field, with did-you-mean hints;
  errors for what the schema rejects, warnings for unknown keys (they still
  load and render).
- `file.ts`: saving keeps the opened file's unknown keys and key order
  (`fileOps.ts` remembers the opened file); `tests/model/file.test.ts` proves a
  load then save is lossless.
- The schema and lint messages were checked equal to the Rust rewrite's.

### Rendering System (`src/utils/rendering/`)

Converts the component tree into a visual TUI representation using ANSI escape codes and Unicode box-drawing characters. Key files: `canvas.ts`, `components.ts`, `ansi.ts`, `borders.ts`.

### Component Library (`src/constants/components.ts`)

Defines `COMPONENT_LIBRARY`: 20 TUI component types (Screen, Box, Grid, Spacer, TextInput, Button, Checkbox, Radio, Select, Toggle, Text, Spinner, ProgressBar, Table, List, Tree, Menu, Tabs, Breadcrumb, Modal), each with default props, layout config, style, and event handlers.

### Export / Code Generation (`src/utils/export/`)

- `codeExporter.ts`: multi-framework code generation (OpenTUI, Ink, BubbleTea, Blessed, Textual and Ratatui). Note that
  `tview-go` appears in the `ExportFormatId` union but has no case in the dispatch,
  so it falls through to "Unsupported export format".
- `textExporter.ts`: Plain text/ASCII export.

### Key Types (`src/types/`)

- `ComponentNode`: Core tree node with `id`, `type`, `props`, `children`, `layout`, `style`.
- `ComponentType`: Union of all supported TUI component type strings.
- `LayoutProps`, `StyleProps`, `EventHandlers`, Prop category types.

### Tree Utilities (`src/utils/treeUtils.ts`)

`findNodeById`, `findParentNode`, `flattenTree`, `cloneNode`, used throughout for tree traversal and manipulation.

### UI Layout

```
┌─ Toolbar ───────────────────────────────────────────┐
│ LeftSidebar │ Canvas (main editor) │ PropertyPanel  │
│  - Palette  │                      │                │
│  - Layers   │                      │                │
└─────────────┴──────────────────────┴────────────────┘
```

- `Canvas.tsx` (`src/components/editor/`): Large file (~44KB). Handles rendering, selection, and drag-and-drop.
- `CommandPalette.tsx`: Cmd/Ctrl+P to open; supports component quick-add and commands.
- `App.tsx`: Wires global keyboard shortcuts (component hotkeys, delete, undo/redo, command palette).

## Tech Stack

- React 19, TypeScript 5.8, Vite 7
- Zustand 5 (state), Tailwind CSS 3 (editor UI styling)
- Lucide React (icons), react-router-dom 7
