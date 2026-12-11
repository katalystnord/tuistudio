# TUIStudio roadmap

## Plan (David, 2026-12-09)

A Rust rewrite with an egui editor was tried from 2026-12-08. Its core,
generators and tools worked and were proven, but its GUI did not come close to
this editor's polish, so this program stays the product and the rewrite's
results were carried over into it, in TypeScript. Done 2026-12-09: this repo
went public with a GitHub Pages site and released 0.4.0, and the Rust rewrite
was deleted entirely (what it had that this editor lacks is listed below).

Steps, in order (each: implement, test with a case that fails when broken on
purpose, document, commit, push):

1. Done (2026-12-09): **layout fixes.** Auto and unset sizes are natural
   instead of 1 cell; children sit inside the parent's border; `align:
   stretch` stretches; per-side padding counts; a size the parent resolved is
   final (grid `auto` stays in its cell); a Text's height follows its wrapped
   lines; text is measured in terminal columns (`string-width`). Proven by
   `web/tests/layout/` against the Rust engine's boxes for seven designs.
2. Done 2026-12-09 (renderer and canvas): **a headless cell renderer** (`render.rs` and `kit.rs` in TypeScript): the
   design as exact terminal cells, with the themes. The canvas paints it, so
   what the editor shows is what the exported code draws; DOM stays only for
   selection and dragging. Proven against the Rust renderer's cells.
3. Done 2026-12-09, all eight (equal to the Rust output, each proven in a
   pseudo-terminal). **Code export** for every target: Ratatui, Bubble Tea, tview, Textual, Ink,
   OpenTUI, Blessed, notcurses (new). Generated code is for people and agents
   to work with (David, 2026-12-09): the design becomes a struct of its data
   (`New<Name>`, fields a program changes, `View`/`render`), with Part, PartAt
   and EntryAt for mouse input, drawing through a kit file in the target's
   language written beside it (`tuistudio_kit.go` and `kit.rs` exist already
   in tuistudio-rs). Each target says what it cannot draw (`gaps`).
4. Done 2026-12-09 (`npm run test:gen`). **Proof for exports:** compile and run each export in a pseudo-terminal
   and compare it with the renderer, cell by cell (tuistudio-rs
   `crates/gen/tests/common`), with each language's own checks.
5. Done 2026-12-09 (`web/cli/`, output equal to the Rust CLI and server). **Tools for agents:** a `tuistudio` command (render as text, check,
   inspect, edit, generate `--watch`) and an MCP server, in Node, sharing
   `web/src` code.
6. **Smaller things:** done 2026-12-09: the strict schema (byte-identical to
   the Rust one) and lint with typo hints (the same messages as the Rust
   `check` on every sample), and saving that keeps unknown keys (it dropped
   unknown top-level and `meta` keys before). Reloading when the file changes on disk, done 2026-12-09 (desktop and
   Chrome/Edge). ANSI 16 and 256-colour export
   and the missing drawings (Toggle, Modal title in the border, a progress bar
   on one line in a narrow box) came with the renderer, done 2026-12-09.
   Open: a progress bar too narrow for its label cuts the label ("50/1" for
   50/100 in 8 cells); dropping the label instead would change the kit every
   generated program embeds, so it waits for a decision.
7. **Website:** GitHub Pages: a landing page and the editor itself (it runs in
   a browser), then make the repo public.

## Review, 2026-12-09

Four read-only reviews (renderer and generators; model, CLI and MCP; editor
UI; Go, build and CI). Every item is checked in the code before it is fixed,
and each fix gets a test that fails when it is undone. Worked in this order:

1. Done: the Go side (watcher races, atomic writes, dialogs, AppImage
   arguments).
2. Done: **Responsive canvas size crashed the editor** (Canvas.tsx effect looped:
   "Maximum update depth exceeded").
3. Done: **Files:** opening a file the page then rejects leaves Go tracking it, so
   Ctrl+S overwrites it; undo goes back across Open (and Ctrl+S then writes
   the old tree into the new file); a change on disk during the reload
   question is lost; in the browser a poll can take the app's own save for
   someone else's.
4. Done: **Undo:** a resize drag, arrow nudges, multi-delete and paste fill the
   50-step history one entry per mousemove or component; moving a component
   down within its parent lands one slot too far; paste loses a Box's fixed
   size.
5. Done: **Keys and commands:** two hotkey maps disagree (Help documents the one
   that loses); Ctrl+Z in a text field undoes the design; the palette's Save
   and the tree's Copy send events nobody hears; light mode is lost on
   reload; PropertyPanel Delete ignores `locked`.
6. Done: **Generators:** wide characters are counted one way when drawn and
   another in text output and generated runs (a regional indicator loses the
   next character); component names and handler names go into generated
   comments unescaped (a newline in a name becomes live code).
7. Done: **MCP and CLI:** an MCP render has no size limit (65535x65535 exhausts
   memory); large request ids come back changed; wrong JSON-RPC error codes;
   edit reports existing errors as warnings; a `__proto__` key in an edit is
   lost; `generate` can write over the design; CLI `new` does not create the
   folder; `save` uses a fixed temporary name.
8. **Refactor:** done 2026-12-09: shared generator helpers in one module
   (`gen/shared.ts`); one command layer for the CLI and the MCP server
   (`cli/commands.ts`); lint and schema from one set of key lists; one wrap;
   one render and layout per change in the editor, with store selectors;
   the dead code the reviews listed deleted; Canvas.tsx, Toolbar.tsx and
   PropertyPanel.tsx split. Found on the way and fixed: the app menu's Copy
   and Paste did nothing, its Save opened Save As, and the property panel
   edited only the first of several selected components. Prettier over
   `web/`, checked in CI. CI: the release workflow is read-only by default,
   takes Go from go.mod and runs lint, format check and tests before
   building; Pages no longer cancels a deployment in progress; the Go tests
   run with `-race`; the AppImage tools are checked against pinned SHA-256;
   the `.deb` registers `*.tui`; `make packages` needs no Go on the host.

Carried over from the Rust rewrite before it was deleted (2026-12-09). Its
egui editor had these, and this editor does not yet:

- **A list of the project's designs**: every `.tui` file in the project (the
  nearest folder above the design with a `.git`, or a folder given), skipping
  dependencies and build output, with a dot on one that appeared or changed
  while you were elsewhere, such as a screen an agent just made.
- **Problems under the canvas**: what `check` finds (lint and overflow),
  listed below the canvas while you edit; clicking one selects the component.
- **More in the export panel**: text with its legend (`tuistudio render`'s
  output) and the spec (`tuistudio inspect`'s), beside text, ANSI and code.

Its notes on rules still open:

- Layout: no flex shrink (children that do not fit overflow and are
  reported, rather than squeezed); margin is added to x and y and does not
  push siblings apart.
- Rendering: content is clipped to its box, as a terminal clips. A horizontal
  Menu supports `justify` start, center and end; the space-* values draw as
  start. Text wraps by character, not by grapheme cluster, so emoji with
  variation selectors or ZWJ sequences may measure wrong (not tested yet).
- Measured with Ratatui 0.30: its `Layout` differs from these flex rules for
  most justify values (centre 3888 of 7350 cases, space-around 6132,
  space-between 3777, start and end 487, start with a fill child 154), which
  is why generated code places boxes itself instead of using `Layout`.

Found while making the website's example designs (2026-12-09), not fixed yet:

- Done 2026-12-11 (David agreed): a Checkbox, Radio or Toggle with no width
  was 20 cells wide whatever its label, so a longer label was cut ("Check
  for update"); it is now as wide as the line it draws. The renderer and the
  width rule share `checkParts`, so the two cannot drift apart.
- Done 2026-12-09: a Text dropped the spaces each line starts with
  (`"  Start / end"` drew as `Start / end`); fixed in the core and the Rust
  and Go kits together, with a Text in `edge.tui` that the pty proof checks.
- Done 2026-12-09: `align: center` and `end` placed children across the
  widest child, not the Box (a Button under a wider Text sat near the
  left). A Box that does not wrap now has one line as deep as itself, as in
  CSS; no sample design's boxes changed.
- Done 2026-12-11 (David agreed): a Text with no width was at least 10
  cells wide, so a centred `"hello"` sat 2 or 3 cells left of centre; it is
  now as wide as its longest line. That uncovered a second bug the floor had
  hidden: the layout measured text with string-width, the renderer with
  unicode-width's rule (397 characters differ), so a box as wide as its text
  cut a character such as U+115F. Text is now measured by the renderer's
  rule. Only the `autosize` and `gallery` sample designs move.
- Done 2026-12-09: a Tree was drawn centred in a box bigger than itself
  (`height: fill` left it floating mid-box); it is drawn from the top left
  now, in the core and both kits. The Trees in `autosize` and `gallery`
  move one cell left.
- Done 2026-12-09: the canvas and the command line ignored the Screen's
  width and height (always 80x25 unless told). Now the canvas's "Screen"
  size follows the Screen (open, edit, undo), "Custom" sets the Screen's
  size, and `render`, `check`, `generate` and the MCP tools draw at the
  Screen's size unless given one; 80x25 for a Screen without a size.
- Done 2026-12-09: `tuistudio render file.tui | head` stops quietly (it
  ended with an EPIPE stack trace).

Packaging, done 2026-12-09: `make packages` builds the Linux binary, `.deb`
and AppImage in Debian 12 with only Docker; the release workflow adds the
AppImage beside the Linux binary, `.deb`, Windows `.exe` and installer and the
macOS app. The AppImage (local and CI builds) was started on Debian 13 with
no GTK or WebKit installed; the `.deb` installs on Debian 12, Debian 13 and
Ubuntu 24.04. The Windows and macOS builds have not been run by us yet.

## Background: the 2026-10-24 plan

Kept for its audit and reasoning; the plan above supersedes its phases.

Decisions so far: aimed at any developer in any terminal UI framework; phase 0 fixes
before building out the stub exporters; each framework adapter generates a module the
developer's own code calls and never edits.
## Context

Goal (David, 2026-10-24): TUIStudio should be a companion program that sits beside
the code editor (VS Code as the example) for the whole life of a program, so people
move back and forth between design, prototype, code and the next iteration. Not a
one-shot "design, export, done" tool, and not tied to one language.

### What it already serves (audited)

| Output | State today |
|---|---|
| Ratatui (Rust) | Real generator; drops gap/padding/align/grid/theme/events; modal not centred |
| Ink (React/TS) | Real generator; duplicate-attribute compile error on default Button |
| OpenTUI (TS) | Stub: most types become `Box`, no text content, nothing mounted |
| Bubble Tea (Go) | Stub: whole design becomes one string |
| Blessed (Node) | Stub: flat boxes, no nesting, name collisions |
| Textual (Python) | Broken: IndentationError; most widgets become `Static("Type")` |
| tview (Go) | Declared in `types/export.ts`, not implemented |
| Plain text, ANSI 16/256/truecolor | Works, but renders Toggle/Tree/Menu/Tabs/Breadcrumb/Modal blank |
| HTML + CSS | Works (terminal-looking page) |

Underneath: the canvas (`Canvas.tsx`, DOM), the text/ANSI renderer
(`utils/rendering/`) and each exporter are separate interpretations of the design,
so they disagree. The layout engine is a partial flexbox (`utils/layout/`). Events,
state and theme are never exported. No tests. Code is only reachable through a
read-only export modal (`ExportPanel.tsx:254`); nothing flows back from code.

### Who and what else it should serve

**Frameworks, by ecosystem** (a target is "first class" once it has the continuous
loop below, not just an exporter):

- Rust: Ratatui, Cursive
- Go: Bubble Tea + Lip Gloss + Bubbles, tview
- Python: Textual, Rich (static output), prompt_toolkit, urwid
- JS/TS: Ink, OpenTUI, Blessed
- C/C++: ncurses, notcurses, FTXUI
- .NET: Terminal.Gui; Java/Kotlin: Lanterna, Mosaic; Haskell: Brick

**Terminal output that is not an app**:

- CLI output: `--help` screens, coloured status lines, progress and table output,
  error formats, so CLIs get designed instead of improvised
- Shell prompts and status lines (tmux, starship-style), MOTD and login banners
- Splash/title screens and ASCII art; BBS/ANSI art (`.ans` export)
- Serial and embedded consoles (fixed size, limited colour)

**Communication and documentation**:

- Mockups for discussing a UI before anyone codes it (link or file a teammate opens)
- README and docs screenshots: SVG/PNG export, and asciinema `.cast` export for
  animated previews (Asciiverse uses 100x30 `.cast` files as every title's preview)
- Terminal-styled web pages via the HTML export

**AI agents as users**:

- An MCP server so an agent (Claude Code in the next pane) can read the current
  design, propose changes and generate code against it; the design becomes a spec
  both human and agent work from. Fits how this team already builds.

## The core idea: one neutral design model, many adapters

```
          design files (ui/*.tui in the project's repo, in git)
                                  |
                core: model + layout + cell renderer (one implementation)
      +-----------+-----------+-----------+-----------+-----------+
      | canvas    | adapters  | static    | live      | agent     |
      | (exact    | per       | outputs   | link      | access    |
      | cells)    | framework | text/ANSI | (running  | (MCP)     |
      |           | + check   | SVG/.cast | app <->   |           |
      |           |           | HTML/.ans | editor)   |           |
```

1. **One renderer**: the canvas, text/ANSI, SVG, `.cast` and HTML outputs all come
   from the same cell grid, so the preview and every static output match.
2. **Neutral layout model**: rows/columns with fixed, min/max, percentage, ratio and
   fill sizing, gaps, padding, alignment, borders with titles, overlays. Each adapter
   declares what it can express; the editor warns per target ("Bubble Tea has no
   grid; this will be emulated with joins"), instead of silently dropping it.
3. **Adapters, not one-shot exporters**: each framework adapter produces an
   *owned module* in that language that the user's code calls and never edits
   (render/view function, state type, named areas/slots, actions with key hints),
   plus an *eject* mode for plain idiomatic code with no dependency. Per ecosystem
   the natural hook is used: Rust proc macro, `go generate`, a Vite/TS import or
   codegen, a Python module that loads the `.tui` at runtime, a CMake/codegen step
   for C/C++.
4. **Slots**: a named region the program draws itself (game board, chart, log
   view). Every framework has an equivalent, so designs can frame code-drawn content.

Where the core lives (TypeScript, or Rust compiled to WASM so native tools can share
it) is a phase-1 decision, made with a spike, not assumed here.

## Living next to the code editor

- Same project folder, no import/export step: TUIStudio saves `ui/*.tui`, the code
  editor edits source, both watch the folder, git sees both.
- Generation runs on save (watch mode) or in the build, so code is never stale.
- Canvas to code: "Show in editor" opens where code uses an element
  (`code --goto file:line`, or `$EDITOR`).
- Code to canvas: a VS Code extension (later) follows the cursor onto design names
  and can host the editor in a webview panel; everything goes through files plus
  one local socket, so other editors work too.
- Live link: a small dev helper per adapter lets a running app reload the design
  without restarting and send its current screen back to the canvas (real data,
  trace-over reference layer).
- `tuistudio check` in CI: code and design agree on names, slots and actions.

## Phases

### Phase 0: stop the bleeding (small, days not weeks)
- Fix the compile/run breakers in the generators people can use now: Ink duplicate
  `bold` attribute, Textual indentation and string escaping, Ratatui empty `vec![]`
  and Select prop, Blessed name collisions.
- Add Vitest plus a CI job that compiles/runs generated code per target. This
  harness carries straight over to the adapters in phase 3.
- Do not build out the stubs here: they would be written against the layout,
  event and state model that phase 1 replaces, and rewritten afterwards.

### Phase 1: one model, one renderer, tests
- Co-design the adapter interface with two very different targets from day one:
  Ratatui (constraint layout, immediate mode) and Bubble Tea (Elm architecture,
  string joining with Lip Gloss), so the neutral model is not biased toward
  flexbox or toward Rust. Bubble Tea is the first stub to be built out, as part
  of this, not before it.
- Spike: where the core lives (TS vs Rust/WASM); decide from measurements.
- Replace `Canvas.tsx`'s `ComponentRenderer` and `utils/rendering/` with the one cell
  renderer; wide characters handled; all 20 components render, plus Slot and the
  composites real apps keep rebuilding (centred modal, help overlay, key-hint
  footer, status bar, confirm dialog, "terminal too small" screen).
- Neutral layout model replaces `utils/layout/`; `.tui` v2 with v1 migration
  (`fileOps.ts:70` accepts only `'1'` today).
- Test runner (Vitest), snapshot tests per component and per output.

### Phase 2: projects, themes, static outputs
- Open a folder; one `.tui` per screen plus a shared theme; diff-friendly format.
- Themes export per target (Rust consts, Lip Gloss styles, Textual CSS, TS objects);
  colour-depth fallback and `NO_COLOR` as design settings.
- New static outputs: SVG/PNG, `.cast`, `.ans`; fix text/ANSI gaps.

### Phase 3: adapters with the continuous loop
- Adapter interface: capabilities, owned-module generation, eject, check.
- Bring the six existing targets up to it, in this order by how far each is from
  working: Ratatui, Ink, Textual, Bubble Tea, OpenTUI, Blessed. Each one proven by
  compiling/running generated code in CI for a fixed set of sample designs.
- Live code pane beside the canvas for the selected target.

### Phase 4: around the editor
- Watch mode, "Show in editor", `tuistudio check`, live-link helpers per adapter,
  VS Code extension, MCP server for agents.
- Import from existing code, best effort, per language (unrecognised code becomes
  Slots), so existing projects can adopt it.

### Phase 5: prototyping and more targets
- Screens linked by key bindings, Play mode with sample data, click-through
  prototypes shareable as a link or file.
- New adapters in demand order: tview, Rich/CLI output, prompt_toolkit, FTXUI,
  ncurses, Terminal.Gui, Cursive, Brick, Lanterna/Mosaic.

## Validation

Real programs, not toy designs, across languages:

- Rust: screens from `av`, `mlxtop`, `plectrum` (Ratatui 0.29 and 0.30 both in use).
- Go, Python, TS: one representative open-source app per framework, recreated and
  compared at the same terminal size.
- Static: an Asciiverse 100x30 `.cast` preview and a CLI `--help` screen.

## Verification

- `cd web && npm run build && npm run lint` and the Vitest suite.
- Per adapter: CI job that generates code from the sample designs and compiles/runs
  it with the target toolchain (cargo, go, python, node).
- Canvas vs outputs: Playwright (already in `web/node_modules`) compares canvas
  cells with the text export for the same design.

## Open questions

- Which non-Rust ecosystems matter most to you first.
- Whether CLI output design and the MCP/agent side belong early rather than late.
