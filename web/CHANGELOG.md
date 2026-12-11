# Changelog

All notable changes to TUIStudio are documented here.

## [0.5.0] - 2026-12-11

### Added

- **Save As** in the app menu (Ctrl/Cmd+Shift+S).
- **`.tui` files open in TUIStudio** after installing the `.deb`.

### Changed

- **The Screen's size is the design's size**: the canvas follows the
  Screen's width and height when you open, edit or undo, and "Custom" sets
  them. `tuistudio` and `tuistudio-mcp` draw at the Screen's size unless
  given one.
- **A Text, Checkbox, Radio or Toggle without a width is as wide as it
  draws**: no more cut-off labels, and short centred text is centred.
- **Faster editing**: the design is laid out once per change, not six
  times, and not at all when the selection changes.

### Fixed

- **Several selected components**: the property panel, Duplicate and
  Delete changed only the first; they change all of them now, as one undo
  step.
- **Menus and keys**: the menu's Copy and Paste did nothing, Save opened
  Save As, the command palette's Save and the layer tree's Copy did
  nothing, and two hotkey tables disagreed (r added a Radio while Help
  said Box). Ctrl+Z in a text field undid the design, not the typing.
- **Undo**: a resize drag filled the history with one step per mouse
  move; it is one step now, as are nudges, multi-delete and paste. Undo
  no longer goes back across Open.
- **Files**: a file the editor could not read was overwritten by the next
  Ctrl+S; a change on disk while the reload question was open was lost;
  saves are atomic, so a crash never leaves half a design.
- **The Responsive canvas size** crashed the editor.
- **Layout**: a Text dropped the spaces its lines start with;
  `align: center` and `end` placed children across the widest child, not
  the Box; a Tree with room to spare was drawn centred; a narrow empty Text was
  laid out one line high but drawn over two.
- **Generated code**: a component or handler name could break the
  generated program (a newline or `*/` in a name); now it cannot, in all
  eight frameworks.
- **`tuistudio-mcp`**: a huge render size ran the server out of memory
  (sizes are 1 to 1000 now), and long numeric request ids came back
  rounded. `tuistudio render | head` no longer ends with an error.

---

## [0.4.0] - 2026-12-09

The first release from github.com/katalystnord/tuistudio.

### Added

- **Desktop app** for Linux (AppImage, `.deb` or a plain binary), Windows
  (installer or portable `.exe`) and macOS (universal app, not signed yet),
  with native file dialogs.
- **Follows the open file**: Ctrl/Cmd+S saves to the open file,
  Ctrl/Cmd+Shift+S asks where. When the file changes on disk, for example
  because a coding agent edited it, the editor loads it, and asks first if
  there are unsaved changes. In the desktop app, and in Chrome and Edge.
- **Cell canvas**: the canvas shows the exact terminal cells the design
  produces, with box drawing, wide characters and the theme's colours.
- **Code for eight frameworks**: Ratatui, Bubble Tea, tview, Textual, Ink,
  OpenTUI, Blessed and notcurses. Each is tested by compiling the generated
  program, running it in a pseudo-terminal and comparing every cell with the
  canvas. Ratatui and Bubble Tea code holds the design's data in a struct and
  says which component is under a mouse click and which handler it names.
  The export panel lists anything a framework cannot draw.
- **Text, ANSI (16, 256 or true colour) and HTML export**, from the same
  renderer.
- **`tuistudio` command and `tuistudio-mcp` MCP server** (built from the
  source with `npm run build:cli`): render, inspect, check, edit, generate
  (with `--watch`), components and schema.
- **Design checks**: a strict JSON Schema for `.tui` files
  (`schema/tui-v1.schema.json`) and problems named by component and field,
  with did-you-mean hints. Saving keeps keys the editor does not know.
- **Slot component**: an area the program draws itself.
- **Examples** in `examples/`, and a website with the editor in the browser:
  https://katalystnord.github.io/tuistudio/

### Changed

- **Layout**: `auto` sizes are natural sizes, children sit inside their
  parent's border, `align: stretch` stretches, padding counts per side, and
  text is measured in terminal columns.

### Known issues

See "Found while making the website's example designs" in `docs/ROADMAP.md`,
among them: a Checkbox, Radio or Toggle without a width is 20 cells wide, and
opening a design does not set the canvas to the Screen's size (both fixed
in 0.5.0).

---

## [0.3.6] - 2026-02-22

### Added

- **Menu global style**: Style (plain / line / filled) is now a single setting for the whole Menu component, not per-item. All items share the same visual style.
- **Menu item colors for all styles**: Custom Normal and Selected text colors are now available for `plain` and `line` menu items, in addition to the existing background + text colors for `filled` items.
- **Table column insert & delete**: Each column header in the Table editor now shows a `+` button (insert column after) and a trash button (delete column).

### Fixed

- **Tabs active tab bottom line**: The active tab no longer shows the horizontal separator line bleeding through its open bottom gap.

---

## [0.3.5] - 2026-02-21

### Added

- **Menu editor overhaul**: Full content editing for Menu items: label, icon (with glyph picker), hotkey, separator, and per-item style (plain / line / filled). Filled items support custom Normal and Selected background + text colors in a collapsible accordion.
- **Custom canvas size**: New "Custom" option in the canvas size selector. Enter any columns × rows and click Apply.

### Changed

- **Modal moved to Layout group**: Modal is now listed under Layout in the component toolbar (Overlay group removed).
- **Menu selected item**: Replaced the numeric index input with a dropdown showing item labels.
- **Color labels**: Menu item color pickers use compact combined labels ("Normal · Background", "Normal · Text", etc.).

### Fixed

- **Number inputs**: Inputs no longer snap to `0` when cleared mid-edit. A new `NumericInput` component holds local string state while focused and only commits on blur.
- **Breadcrumb height**: Default height is now 1 row instead of 3.

### Removed

- **Popover and Tooltip components**: Removed; not applicable to terminal UIs.
- **Drop Shadow option**: Removed from all components (had no effect in terminal rendering).

---

## [0.3.4] - 2026-02-21

### Changed

- **macOS DMG installer**: Installer now uses `create-dmg` for a styled disk image with background art and proper icon layout.

---

## [0.3.0] - 2026-02-20

### Added

- **Multi-select**: Shift-click components in the Layers panel or on the Canvas to build a multi-selection for batch operations.
- **Group into Box (multi-select)**: Shift-select sibling components, then right-click → "Group into Box" to wrap all selected items into a single Box container.
- **Ungroup**: Right-click any Box with children → "Ungroup" promotes all children to the parent level and removes the container. Works on multiple selected groups at once.
- **Escape to deselect**: Press Esc to clear the current selection.

### Removed

- **"Add to Box"** context menu item (was a duplicate of "Group into Box").
- **Landing page**: removed from the desktop app (not relevant in a native context).

## [0.2.0] - 2026-02-19

### Added

- **Gradient backgrounds**: Background color picker now includes a Gradient tab with angle control (0-360°) and N color stops (add, remove, reposition). Gradients are rendered as discrete character-cell bands in the editor, matching exact terminal ANSI output.
- **ANSI gradient export**: Exported ANSI output uses per-column true-color (`\x1b[48;2;r;g;b]`) background codes so the gradient renders correctly in any true-color terminal.

## [0.1.0] - 2026-02-11

### Added

- **Visual Canvas**: Drag-and-drop components with live ANSI preview at configurable zoom levels.
- **20+ TUI Components**: Screen, Box, Button, TextInput, Checkbox, Radio, Select, Toggle, Text, Spinner, ProgressBar, Table, List, Tree, Menu, Tabs, Breadcrumb, Modal, Popover, Tooltip, Spacer.
- **Layout Engine**: Absolute, Flexbox, and Grid layout modes with full property control.
- **Color Themes**: Dracula, Nord, Solarized Dark/Light, Monokai, Gruvbox, Tokyo Night, Nightfox, Sonokai, all updating the canvas in real-time.
- **Dark / Light Mode**: Toggle between dark and light editor UI; persists across sessions.
- **Layers Panel**: Hierarchical component tree with drag-to-reorder, visibility toggle, lock, and inline rename.
- **Property Panel**: Edit layout, style, and component-specific props for the selected component.
- **Undo / Redo**: Full history for all tree mutations.
- **Save / Load**: `.tui` JSON format via native OS file picker (Chrome/Edge) or browser download (Firefox/Safari).
- **Multi-Framework Export**: Generate code for Ink, BubbleTea, Blessed, Textual, OpenTUI, Tview.
- **Command Palette**: `Cmd/Ctrl+P` for quick component creation, theme switching, and dark/light mode toggle.
- **Settings**: Accent color presets, dark/light mode toggle, and default download folder.
- **Landing Page**: Marketing page with feature carousel.
