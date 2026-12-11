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
npm run build:cli # cli/ bundled into dist-cli/tuistudio.mjs and tuistudio-mcp.mjs
npm run test:gen  # the generators' pty proof (needs cargo, Go); npm test skips *.pty.test.ts
node scripts/screenshot-designs.mjs <dir> <design.tui>...   # PNGs, needs npm run dev
node scripts/check-canvas.mjs [<dir>]   # the real canvas paints render()'s cells; click, hover, drag; needs npm run dev
```

Tests live in `tests/`, outside `src/`, so the app's `tsc -b` does not compile
them. A new rule needs a test that fails when the rule is broken on purpose.

## Architecture

### State Management (Zustand stores in `src/stores/`)

- **componentStore.ts**: The core store. Manages the component tree (`ComponentNode[]`), history/undo-redo, and all tree mutations (add, remove, update, move, duplicate). One user action is one undo step: wrap several mutations in `batch(fn)`, or a gesture spanning many events in `beginBatch`/`endBatch` (`tests/stores/`).
- **canvasStore.ts**: Viewport state: zoom, pan, grid settings, canvas dimensions. In `screen` mode the canvas is the design's Screen size (`screenSync.ts`, by `screenSize` in core; 80x25 without one), as `tuistudio render` draws it; the Custom size is written into the Screen.
- **selectionStore.ts**: Multi-selection (selected, hovered, focused component IDs).
- **themeStore.ts**: TUI color theme for rendering.

### Data Flow

1. User actions mutate `componentStore` (the source of truth).
2. `LayoutEngine` (`src/utils/layout/engine.ts`) computes positions/sizes from the component tree + canvas dimensions.
3. `Canvas.tsx` paints the core renderer's cells (`render()` in `src/core/`) on
   an HTML canvas, with transparent hit boxes on top for the interaction.
4. `PropertyPanel.tsx` (`src/components/properties/`) shows the first selected
   component; every edit goes through `useEdit` (`edit.ts`) to all selected
   components (in the Content tab, those of the same type) as one undo step
   (`tests/stores/edit.test.ts`). The Content tab is `ComponentProps.tsx`, the
   item-list editors `itemEditors.tsx`, a Text's content `TextContentEditor.tsx`.

### Layout Engine (`src/utils/layout/`)

- `engine.ts`: Orchestrates layout calculation; dispatches to flexbox, grid, or absolute sub-engines.
- `flexbox.ts` / `grid.ts` / `absolute.ts`: Individual layout algorithm implementations.
- `autosize.ts`: natural (`auto`) sizes; `node.ts`: reading props, padding (per
  side) and border sides; `measure.ts`: text width in terminal columns, each character as `put` writes it (`charWidth`), so a box as wide as its text holds it. A Text's height is the
  number of lines the renderer draws (`kit.textLines`), one wrap for both.
- The rules (2026-12-09, listed at the top of `engine.ts`): auto and unset sizes
  are natural, children sit inside the parent's border, `align: stretch`
  stretches, per-side padding counts, a size the parent resolved is final, a
  Text's height follows its wrapped lines, text is measured in terminal columns.
  `tests/layout/layout.test.ts` has one test per rule and checks every box of
  the sample designs in `tests/layout/designs/` against `fixed-golden.json`,
  first computed by the Rust rewrite's engine, which proved the same rules;
  this engine owns it now (`UPDATE_GOLDEN=1 npx vitest run tests/layout`).

### The cell renderer (`src/core/`, headless)

The design as the exact terminal cells it produces: `render(design, {width,
height})` gives a `Buffer` of cells (symbol, fg, bg, modifiers) and regions;
`drawList` gives each component's drawing steps (`Op`) and its content as data
(`Data`, drawn by `kit.ts`), which the code generators turn into framework
calls. `toText`, `toAnsi`/`toAnsiWith` (truecolor, 256, 16) and `legend`.
`theme.ts` holds the themes (the store re-exports them).

A port of the Rust rewrite's `render.rs` and `kit.rs`, names kept so the two
compare side by side. `tests/render/` checks every cell of seven designs against
`cells-golden.json` (first written by the Rust renderer, owned here now;
`UPDATE_GOLDEN=1` rewrites it) and the kit's lines and
styles directly; text and ANSI output matched the Rust CLI byte for byte.
Character widths in `put` follow unicode-width 0.2.3 through an exception table
over string-width (397 code points differ). One deliberate difference: `wrap`
puts a too-wide character on its own line where Rust loops forever. No React,
DOM or zustand imports here.

### Design model checks (`src/model/`)

- `catalog.ts`: the component catalogue (types, props, value shapes, allowed
  keys, container rule), derived from `COMPONENT_LIBRARY` where it can be.
- `schema.ts`: the strict `.tui` v1 JSON Schema, committed as
  `schema/tui-v1.schema.json` (rewrite with
  `UPDATE_SCHEMA=1 npx vitest run tests/model`). Strict for writing; loading
  stays lenient.
- `lint.ts`: problems named by component and field, with did-you-mean hints;
  errors for what the schema rejects, warnings for unknown keys (they still
  load and render).
- `file.ts`: saving keeps the opened file's unknown keys and key order
  (`fileOps.ts` remembers the opened file); `tests/model/file.test.ts` proves a
  load then save is lossless.
- The schema and lint messages were checked equal to the Rust rewrite's.
- Following the open file (`utils/fileOps.ts`): a change on disk loads into the
  editor, asking first if there are unsaved changes; `tests/model/follow.test.ts`
  (jsdom) covers it.

### Command line and MCP server (`cli/`, Node only)

`cli/tuistudio.ts` (render, inspect, check, edit, new, generate with
`--watch`, components, schema) and `cli/mcp.ts` (the same as MCP tools on
stdio, hand-written JSON-RPC; tool list in `cli/tools.ts`) are ports of the
Rust rewrite's `crates/cli` and `crates/mcp`. The work itself is
`cli/commands.ts` (render, check, generate, edit, create), shared by both
front ends, which only read their own arguments and print; the MCP tools are
the `Server` methods named in `cli/tools.ts`.
`cli/files.ts` reads and writes with Rust's io messages, `cli/code.ts` finds
event handlers in source (`check --code`), `cli/gen.ts` adapts `src/gen`
(formats with rustfmt and gofmt when installed). Type-checked by `tsc -p cli`
(its own tsconfig, with @types/node), bundled by `scripts/build-cli.mjs`.

The model side is headless and lives in `src/model/`: `edit.ts` (structured
edits, all or nothing, a port of edit.rs), `inspect.ts`, `describe.ts`
(`components`), `check.ts` (lint plus overflow), `load.ts` (the Rust
`TuiFile` loader's checks and messages), `json.ts` and `serde.ts`
(serde_json's parser and messages, line and column included) and `rust.ts`
(Rust's `{:?}` quoting). Tests: `tests/model/edit.test.ts`,
`inspect.test.ts`, `tests/cli/` (against a freshly built bundle). Output
matched the Rust CLI byte for byte before the Rust rewrite was dropped.

### Component Library (`src/constants/components.ts`)

Defines `COMPONENT_LIBRARY`: 20 TUI component types (Screen, Box, Grid, Spacer, TextInput, Button, Checkbox, Radio, Select, Toggle, Text, Spinner, ProgressBar, Table, List, Tree, Menu, Tabs, Breadcrumb, Modal), each with default props, layout config, style, and event handlers.

### Code generators (`src/gen/`, headless)

A port of tuistudio-rs `crates/gen`, all eight targets (Ratatui, Bubble Tea,
Textual, Ink, OpenTUI, Blessed, tview, notcurses): `generate(target, design, opts, name, pkg, source, format?)`, `TARGETS`,
`gaps`, `supportFiles` (the Go kit for Bubble Tea). Each entry of `TARGETS`
carries its own `generate`, so a new target is one file and one entry.
`shared.ts` holds what every generator starts from (`prepare`: drawing steps,
theme, components by id, runs) and the shared naming (`describe` for the
comment text, `Names` with a target's `Naming` for colours and styles);
`cells.ts` `marked` finds the cells a step sets. Generators write the core's
`drawList` steps as framework calls and never decide what a component looks
like. Text from the design (names, handlers, the file name) goes into a
comment or docstring only through `commentText` (`gen/text.ts`): one line,
unable to end the comment in any target; `edge.tui` holds hostile names and
the pty proof compiles them. A run's segments carry their width in cells,
by `symbolWidth` (`core/cells.ts`), the rule `put` writes by. `kits/` holds the Rust core's `kit.rs` and the Go kit, copied as they are
(imported `?raw`; the Go kit has its own `go.mod` to stay out of the root Go
module). They came from the Rust rewrite and are maintained here now: the
Rust kit draws inside every generated Ratatui program, so a change to how
something looks goes into `src/core/kit.ts` and `kits/kit.rs` (and the Go
kit) together, and the pty tests prove they still agree.

- `tests/gen/golden.test.ts`: output equal byte for byte to `golden/` (first
  written by the Rust CLI, which these generators matched; after a deliberate
  generator change, `UPDATE_GOLDEN=1 npx vitest run tests/gen/golden.test.ts`
  rewrites them, then review the diff). Ratatui and Bubble Tea code goes
  through rustfmt and gofmt; so do the tests (`tests/gen/format.ts`); the browser cannot, so its code is as
  written (it compiles and draws the same). The other six take no formatter
  and are also compared unformatted. `.prettierignore` leaves `golden/` alone.
- `tests/gen/*.pty.test.ts`: every sample design and `edge.tui` compiled into
  one program per target (cache in `node_modules/.cache/tuistudio-gen`), run
  in a pseudo-terminal (node-pty), the screen read by `@xterm/headless` and
  compared cell by cell with `render`; plus the state `CASES` (fields changed
  in Rust and Go against the design edited the same way). Each runs the
  target's own checks first, as in Rust: ruff check and ruff format --check
  (Textual, a uv venv), strict tsc (Ink, OpenTUI under Bun, Blessed with
  checkJs), `cc -Wall -Wextra -Wpedantic -Werror` (notcurses). Blessed is
  compared with the core's 256-colour export (`differences256`), notcurses
  without dim and with reverse as swapped colours, the pty answering OSC 10/11
  (`differencesWithoutDimAndReverse`, `run(.., true)`). Break a new drawing
  path on purpose and watch the screen comparison catch it.

### Export / Code Generation (`src/utils/export/`)

- `generatedCode.ts`: the export panel's use of `src/gen` (every framework
  in `TARGETS`), with the gaps and the kit file saved beside the code.
- `cellExport.ts`: plain text, ANSI (16 colours as the theme's slots, 256,
  true colour) and the HTML page, all from the core's `render()` with the
  canvas's tree, theme and size; `ansiHtml.ts` shows ANSI as HTML in the
  theme's palette. `tests/render/export.test.ts`. The old per-component text
  renderer (`utils/rendering`) is gone: everything draws through `src/core`.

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

- `Canvas.tsx` (`src/components/editor/`): renders the design with the core's
  `render()` (the theme from themeStore, the canvas size and responsive flag)
  and paints the Buffer through `canvas/CellCanvas.tsx` and
  `canvas/paintCells.ts`: one cell per grid square, in device pixels with cell
  edges rounded once so neighbours meet at any zoom; box drawing and block
  characters as shapes (`canvas/boxdraw.ts`, a port of the Rust editor's); a
  wide character centred over its cells in the first cell's colours (a
  terminal never writes the cells it covers). The DOM keeps only transparent
  hit boxes per component, placed from the renderer's regions: selection,
  hover, drag (moves by the pointer's movement in cells), resize handles, drop
  line, and the red layout warning outline. Never draw a component in the DOM:
  a change in how something looks goes in the core.
- The editor lays out and renders the design once per change:
  `canvas/useDesignView.ts` memoises `render()` on the tree, theme and canvas
  size and is shared by the canvas, its hit boxes (`canvas/HitBox.tsx`, which
  read the selection through a selector) and the sidebar's layout warnings.
  Components read stores through selectors (`useStore((s) => s.x)`) or
  `getState()` in handlers; a whole-store `useStore()` re-renders on every
  change. A new component comes from `newComponent` (constants) and is added
  with `addComponent` (utils/commands.ts).
- `tests/canvas/`: `check.ts` rasterises recorded 2D calls and compares every
  cell with the Buffer, font-independently (backgrounds, text and its colour,
  bold, italic, underline, crossed-out, wide characters, box drawing arms from
  the Unicode names in `box-names.json`, joints between cells, blocks);
  `paint.test.ts` runs it on paintCells for every sample design, three themes
  and three cell sizes, and on a buffer with every box character and modifier.
  `scripts/check-canvas.mjs` runs the same check on the editor's real canvas.
- `CommandPalette.tsx`: Cmd/Ctrl+P to open; supports component quick-add and commands.
- `Toolbar.tsx`: the toolbar; its menu (`toolbar/AppMenu.tsx`), dialogs (`toolbar/modals.tsx`, `SettingsModal.tsx`) and accent colours (`toolbar/accent.ts`) are in `toolbar/`. Menu items call `utils/commands.ts` like the shortcuts do.
- `App.tsx`: the one keyboard shortcut handler (component keys, delete, undo/redo, copy/paste, save, command palette). The keys that add components are `COMPONENT_HOTKEYS` in `constants/components.ts`, which the floating toolbar and Help also read. Copy, paste and save are functions in `utils/commands.ts`, shared by the shortcuts, the command palette and the tree menu.

## Tech Stack

- React 19, TypeScript 5.8, Vite 7
- Zustand 5 (state), Tailwind CSS 3 (editor UI styling)
- Lucide React (icons), react-router-dom 7
