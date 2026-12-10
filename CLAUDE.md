# CLAUDE.md

Guidance for Claude Code working in this repository.

## What this is

TUIStudio: a Figma-like visual editor for Terminal User Interfaces. Design a TUI by
dragging components onto a canvas with live ANSI preview, then export code for
OpenTUI, Ink, BubbleTea, Blessed, Textual and Ratatui.

This repo is a **single self-contained tree**: the React editor lives in `web/`, the
Wails v2 desktop app lives at the root. There is no git submodule.

The whole tree is MIT. `web/LICENSE` covers the editor, `LICENSE` covers the rest.

Future direction is in `docs/ROADMAP.md` (planned 2026-10-24, not started; phase 0 first).

## Provenance (read this before "fixing" anything upstream-related)

The original repository, `github.com/jalonsogo/tui-studio`, was **deleted**. It is a
404. Any URL pointing there in upstream READMEs, comments or configs is dead.

`web/` comes from the surviving mirror `github.com/danielbodnar/tui-studio` at
`0e94d9b`, the newest copy of the app anywhere (checked 2026-09-20 against every
mirror). It includes Javier's last app commits: the Ratatui exporter fix (`551319b`,
2026-04-07), the About-modal version feature (`3be7933`) and Ivan Pedrazas' fixes.

Other surviving mirrors of the app, all older: `oyabun/tui-studio` (Feb 2026) and
`LIUXIN557/tui-studio-i18n` (that plus i18next).

### The desktop app was rewritten (2026-09-27)

The tree was first assembled with the author's own Wails shell, from
`oyabun/tui-studio-desktop` (a direct copy of his desktop repo) plus history merged
from `LIUXIN557/tui-studio-desktop-i18n`. That shell never had a licence: no
`LICENSE` in its full history and no statement anywhere, so default copyright
applied, unlike the MIT app. Rather than ship one program under two licence
situations, it was deleted and replaced with new code.

The rewrite was built from a spec of what `web/` needs from a host, written by
an agent that read `web/` only. The implementer had seen the old shell, so it is
not a strict clean-room rewrite; the design differs on purpose instead: there is no injected script
faking File System Access handles; `web/src/utils/desktop.ts` calls the Go methods
directly. The icon was redrawn from the MIT logo in `web/public/favicon_dark.svg`.

**Rule: do not copy anything from the old shell back in.** That covers the
private archive below and the mirrors above
(`oyabun/tui-studio-desktop`, `LIUXIN557/tui-studio-desktop-i18n`). This includes
its release workflow, Makefile and `cmd/studio` picker. Write new code instead.

## Layout

```
.
├── CLAUDE.md             # this file
├── LICENSE               # MIT, everything outside web/
├── .github/workflows/release.yml
├── main.go               # window options; embeds web/dist and build/appicon.png
├── desktop.go            # Desktop: Go methods bound as window.go.main.Desktop
├── desktop_test.go
├── wails.json            # frontend:dir = "web"
├── Makefile
├── scripts/build-deb.sh  # .deb from build/bin/TUIStudio
├── scripts/build-appimage.sh      # AppImage (bundles GTK and WebKitGTK)
├── scripts/linux-build.Dockerfile # Debian 12 build image for make packages
├── build/
│   ├── appicon.svg       # icon source (MIT logo on a rounded square)
│   └── appicon.png       # rendered from it; bin/ and deb/ are build output
└── web/                  # the React editor (vendored)
    ├── CLAUDE.md         # frontend architecture notes
    ├── LICENSE           # MIT
    ├── cli/              # tuistudio and tuistudio-mcp (Node, bundled to dist-cli/)
    └── src/utils/desktop.ts   # the only code that talks to Go
```

## Commands

Frontend only (no Go toolchain needed):

```bash
cd web
npm ci
npm run dev        # Vite dev server on http://localhost:5173
npm run build      # tsc -b && vite build, output to web/dist
npm run lint       # clean
npm test           # Vitest (tests/): layout rules and golden boxes
npm run build:cli  # tsc -p cli, then web/dist-cli/tuistudio.mjs and tuistudio-mcp.mjs
```

### Command line and MCP server

`web/cli/` is the Rust rewrite's `tuistudio` command and `tuistudio-mcp` server
(tuistudio-rs `crates/cli`, `crates/mcp`) ported to Node: same commands, flags,
output, messages and exit codes; same MCP tools, argument schemas and results.
`npm run build:cli` bundles each into one file (esbuild, every dependency
inside), and `package.json` `bin` names them, so `npm link` puts both on the
PATH. MCP config: `claude mcp add tuistudio -- tuistudio-mcp`, or `node
<repo>/web/dist-cli/tuistudio-mcp.mjs` as the command (never `npm run`: npm
prints to stdout, which is the MCP channel).

- The MCP server is hand-written JSON-RPC over stdio (initialize, ping,
  tools/list, tools/call), not `@modelcontextprotocol/sdk`: four methods did
  not justify the SDK's dependency tree, and the tool list (`cli/tools.ts`) is
  the Rust server's, schema for schema.
- Messages for bad input match serde_json's, line and column included:
  `src/model/json.ts` parses as serde_json does, `serde.ts` gives its type
  messages, `load.ts` checks a `.tui` as the Rust `TuiFile` loader does,
  `edit.ts` reads operations as the Rust `Op` enum. `rust.ts` quotes strings
  as Rust's `{:?}`.
- Differences on purpose: `--version`, `--help` and the MCP `layout`
  argument have no `web` layout (this editor has the corrected one only); an
  edit keeps the file's key order and keys, where Rust rewrites the file in
  its own field order (and its `Map::remove` reorders keys). Since the review
  (2026-12-09): with no size given, both draw at the Screen's width and
  height (80x25 without them), as the editor's canvas does; width and height are 1 to 1000 in MCP as in the CLI (a
  65535x65535 render ran the server out of memory); JSON-RPC errors use the
  spec's codes (-32700 for a line that is not JSON, -32600 for a bad id,
  -32602 for unreadable `tools/call` params) where rmcp ignored the line or
  said -32601; a numeric id comes back exactly as sent; `generate` will not
  write over a `.tui`; `edit` reports errors and warnings separately (the
  command line too); `new` makes missing folders. The Rust `--layout` option
  and MCP `layout` argument are gone (2026-12-09; MCP ignores unknown
  arguments). Both front ends call `cli/commands.ts` for the work.
- Tests: `tests/cli/cli.test.ts` and `mcp.test.ts` (ports of the Rust
  tests, run against a fresh bundle) and `tests/model/edit.test.ts`,
  `inspect.test.ts`. The output was compared byte for byte with the Rust
  binaries on every sample design (2026-12-09) before the Rust rewrite was
  dropped; this tree is now the only implementation.

Desktop app (Go 1.25+, Node 20+, Wails CLI v2, Linux: `libgtk-3-dev
libwebkit2gtk-4.1-dev`):

```bash
make build         # wails build -tags webkit2_41, output build/bin/TUIStudio
make deb           # build + scripts/build-deb.sh, output build/deb/
make appimage      # build + scripts/build-appimage.sh, output build/appimage/
make packages      # all Linux files in Debian 12 via Docker (glibc 2.36 floor)
make dev           # wails dev; starts Vite itself via wails.json
make test          # builds web/dist, then go test
```

`webkit2_41` is needed on the 4.1 ABI (Ubuntu 22.04+, Debian 12+, Fedora 40+, Arch,
openSUSE). `wails doctor` wrongly reports libwebkit missing there.

Go 1.25 is what Wails v2.16.0's own `go.mod` declares, so `go.mod` cannot go
lower without downgrading Wails.

## Build gotchas

1. **`main.go` has `//go:embed all:web/dist`.** Plain `go build` or `go test` fails
   on a fresh clone because `dist/` is gitignored. Build the frontend first
   (`make test` does), or use `wails build`.
2. `web/wailsjs/` and `web/package.json.md5` are regenerated by every Wails build or
   dev run and are gitignored. Nothing imports `wailsjs`: `desktop.ts` declares its
   own types. If you change a method in `desktop.go`, update `desktop.ts` to match;
   the generated `web/wailsjs/go/main/Desktop.d.ts` is a handy cross-check.
3. `npm ci` emits a stale `caniuse-lite` warning. Harmless.
4. The production bundle is a single ~970 kB chunk and Vite warns about it.
   Inherited. Do not "fix" it unless asked.

## Architecture

### Frontend (`web/`)

`web/CLAUDE.md` holds the detailed notes. Summary:

- **State**: Zustand stores in `src/stores/`. `componentStore.ts` is the source of
  truth (component tree, undo/redo history, all mutations). Plus `canvasStore`,
  `selectionStore`, `themeStore`.
- **Flow**: user action mutates `componentStore` -> `src/utils/layout/engine.ts`
  computes geometry (dispatching to `flexbox.ts` / `grid.ts` / `absolute.ts`) ->
  `src/core/render.ts` turns it into terminal cells -> `Canvas.tsx` paints them ->
  `PropertyPanel.tsx` reads and writes the selection.
- **Component library**: `src/constants/components.ts` defines 20 TUI types.
- **Export**: `src/gen/` generates code for eight frameworks (Ratatui, Bubble
  Tea, Textual, Ink, OpenTUI, Blessed, tview, notcurses), equal to the Rust
  rewrite's; `src/utils/export/generatedCode.ts` feeds the export panel.
  `cellExport.ts` does plain text, ANSI 16/256/true colour and HTML.
- `Canvas.tsx` is large (~44 kB). Read it fully before editing it.

Stack: React 19, TypeScript 5.8, Vite 7, Zustand 5, Tailwind 3, lucide-react,
react-router-dom 7.

### Desktop app (root)

Wails binds a `Desktop` struct into the page as `window.go.main.Desktop`, and its
runtime as `window.runtime`. `web/src/utils/desktop.ts` wraps both with typed
functions and an `isDesktop()` check. The callers branch on it:

- `fileOps.ts`: open, save and follow the `.tui` (the design methods below),
  errors via `ShowMessage`
- `downloadManager.ts`: default download folder (`ChooseFolder`,
  `WriteIntoFolder`). On desktop the folder is stored as a path in localStorage
  (`settings-download-folder-path`), so it survives a restart; the browser version
  only has an in-memory handle.
- `ExportPanel.tsx`: export into that folder, otherwise a save dialog, since the
  WebView has no download manager; copy via `runtime.ClipboardSetText`
- `Toolbar.tsx`: About link via `runtime.BrowserOpenURL`

In a browser `isDesktop()` is false and every path keeps its original web
behaviour, including the File System Access API in Chrome and Edge.

The open design (`design.go`): `OpenDesign`, `SaveDesign`, `SaveDesignAs` and
`StartupDesign` (a `.tui` named on the command line) remember the file, and a
watcher polls it every 500 ms; a change that is not the app's own write goes to
the page as the `design:changed` event. The watcher reads under the lock the
app holds while saving, so its own save never comes back as a change, and it
sends a change only once two rounds read the same bytes, so a file another
program is still writing is not sent half written. Every write is atomic
(`fileio.go`: a temporary file renamed over the target, permissions kept).
`SaveDesign(path, content)` takes the path of the file the page has open, so
a file Go opened but the page rejected is never written; it accepts only a
file the user opened, saved through a dialog or named on the command line. `fileOps.ts` then loads it (keeping the
selection), or asks first through `AskReload` when the editor has unsaved
changes. Ctrl/Cmd+S writes straight to the open file, Ctrl/Cmd+Shift+S asks
where. In Chrome and Edge the same works through the File System Access handle,
polled once a second. This is how a coding agent edits the `.tui` while the
canvas follows.

Conventions in `desktop.go`: a cancelled dialog returns an empty path, not an
error. `WriteIntoFolder` accepts only a bare filename and an existing absolute
folder, so the page cannot write elsewhere. Keep it that way.

Project files use a `.tui` JSON format (version, theme, component tree).

### Testing

- `go test` covers `WriteIntoFolder` and the design watcher (`design_test.go`).
- The bindings can be driven from a normal browser: `wails dev` serves the page with
  live Go bindings at `http://localhost:34115`. Playwright is in `web/node_modules`
  and system Chrome works with `channel: 'chrome'`. That is how folder export and
  clipboard were verified.
- Native Save/Open/folder dialogs and `ShowMessage` need a human to click them.

## Working rules

- `web/` is vendored source. Edit it in place and commit normally.
- Do not add `.gitmodules` or any reference to `jalonsogo/tui-studio`.
- Keep the two `CLAUDE.md` files distinct: this one covers the whole system, the one
  in `web/` covers the frontend internals.
- Frontend changes: `cd web && npm run build` before declaring done.
- Go changes: `make build` and `make test`. `go build` alone is not enough because
  of the embed.

## Repository and CI

Home: `https://github.com/katalystnord/tuistudio`. Its history starts fresh from the
rewritten tree (2026-09-27), so it contains no commit with the old shell.

Releases are built and published on GitHub, and nowhere else.

The forge (`git.katalyst.now`) holds two private repos and builds nothing:

- `katalystnord/tuistudio`: a pull mirror of GitHub. Never push to it.
- `katalystnord/tuistudio-old` (the `archive` remote): the original 11-commit
  history, tag `archive/pre-publish`. It includes the unlicensed shell, so it
  must stay off GitHub: never push it, the archive tag or any commit from it
  to `origin` (push tags by name, never `--tags`).

`.github/workflows/release.yml` (written fresh, not from the old shell) runs on `v*`
tags and by hand:

- `linux-windows`: in a `node:22-bookworm` container on an Ubuntu runner. Runs the
  editor's lint, format check and tests, builds the editor, runs the Go tests, builds the Linux binary, `.deb` and AppImage, and cross-compiles
  the Windows `.exe` and NSIS installer. Debian 12 is chosen so the Linux binary's
  glibc floor stays low.
- `macos`: universal `.app`, zipped, unsigned.
- `publish`: tags only. Creates the GitHub release with every file plus `SHA256SUMS`.

Permissions are read-only by default; only `publish` may write. Go comes from
`go.mod` everywhere. `scripts/build-appimage.sh` checks the pinned tools'
SHA-256 before running them (a mismatch deletes the file and stops). The
`.deb` ships `usr/share/mime/packages/tuistudio.xml`, so `*.tui` opens in
TUIStudio (registered by shared-mime-info's dpkg trigger; checked on Debian 12).

To test a workflow change, run it on GitHub: `gh workflow run release.yml
--ref main` builds every file as artifacts and publishes nothing (`publish`
runs on tags only). Last run by hand: 2026-12-10, all jobs green.

`web/.github/dependabot.yml` sits in a subdirectory, so GitHub ignores it.

The repo URL appears in `main.go` (macOS About), `web/src/components/editor/Toolbar.tsx`
(About panel), `README.md` and `web/README.md`. If the repo moves:

```bash
grep -rl "github.com/katalystnord/tuistudio" . --exclude-dir=.git \
  --exclude-dir=node_modules --exclude-dir=dist \
  | xargs sed -i 's#github.com/katalystnord/tuistudio#<new-host/path>#g'
```

That also rewrites the module path in `go.mod`, which is intended.

Upstream author attribution to Javier Alonso in `web/` is intact, as is its licence.

## The AppImage

`scripts/build-appimage.sh` bundles GTK (linuxdeploy-plugin-gtk) and WebKitGTK.
WebKit starts its helpers (WebKitWebProcess, WebKitNetworkProcess) from a
directory compiled into libwebkit2gtk under `/usr`; the bundled copy has every
`/usr` replaced by `././` and AppRun changes into `$APPDIR/usr`, so the helpers
come from the AppImage. AppRun also sets `LD_LIBRARY_PATH` to `usr/lib`, since
the helpers' own library path does not reach it. The plugin forces
`GDK_BACKEND=x11` (XWayland on Wayland desktops). Libraries on linuxdeploy's
exclude list (X11, Wayland, fontconfig, freetype, GL, EGL, GLESv2, ALSA) come
from the host. Proof that it works: run it in `debian:trixie-slim` with only
those host libraries installed, on an Xvfb display shared into the container
(`--ipc=host` for MIT-SHM), with `APPIMAGE_EXTRACT_AND_RUN=1`, and screenshot.
