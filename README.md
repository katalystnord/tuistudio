# TUIStudio

A visual designer for terminal user interfaces. Drag components onto a canvas,
arrange them with a real layout engine, see a live ANSI preview, and export working
code for the TUI framework of your choice.

It runs as a web app, or as a desktop app with native file dialogs.

## Export targets

Ratatui (Rust), Bubble Tea and tview (Go), Textual (Python), Ink and OpenTUI
(TypeScript), Blessed (Node.js) and notcurses (C), plus plain text, ANSI (16,
256 or true colour) and HTML. Every target draws exactly what the canvas shows:
the tests compile each generated program, run it in a terminal and compare
every cell.

`examples/` holds the designs pictured on the website, to open and change: a
deploy monitor, a file browser and a settings dialog, and four real terminal
programs rebuilt in TUIStudio (Jopline, Plectrum, asciigram and Drawscii).

## Web app

Needs Node.js 20+.

```bash
cd web
npm ci
npm run dev        # http://localhost:5173
npm run build      # production bundle in web/dist
```

In Chrome and Edge, saving, opening and the export folder use the browser's native
file pickers. Other browsers fall back to plain downloads and file uploads.

## Command line and MCP

`tuistudio` works with `.tui` designs from a terminal, and `tuistudio-mcp` offers
the same to a coding agent over MCP (stdio). Both are plain Node programs (Node
20+), built into `web/dist-cli/` with every dependency bundled:

```bash
cd web
npm ci
npm run build:cli      # web/dist-cli/tuistudio.mjs and tuistudio-mcp.mjs
npm link               # optional: puts tuistudio and tuistudio-mcp on your PATH

tuistudio render ui/main.tui              # the screen as terminal cells, plus a legend
tuistudio render ui/main.tui --format ansi256 --size 100x30
tuistudio inspect ui/main.tui             # the tree, only what differs from defaults
tuistudio check ui/main.tui --code src    # problems, and handlers missing from the code
echo '[{"op":"set","target":"title","props":{"content":"Deploys"}}]' | tuistudio edit ui/main.tui -
tuistudio new ui/settings.tui --name Settings --theme nord
tuistudio generate ratatui ui/main.tui -o src/ui.rs --watch
tuistudio components Table
tuistudio --help                          # every command and option
```

`generate` writes Ratatui, Bubble Tea, tview, Textual, Ink, OpenTUI, Blessed and
notcurses code that draws exactly what `render` shows. `check` exits 1 on
errors (`--strict`: on warnings too).

To give an agent the MCP server, run from the project folder (paths in tool
calls are relative to it):

```bash
claude mcp add tuistudio -- tuistudio-mcp
```

or, without `npm link`, in an MCP client's configuration (`.mcp.json` for Claude
Code):

```json
{
  "mcpServers": {
    "tuistudio": {
      "command": "node",
      "args": ["/path/to/tuistudio/web/dist-cli/tuistudio-mcp.mjs"]
    }
  }
}
```

Its tools are `render`, `inspect`, `check`, `components`, `edit`, `new_design`
and `generate`.

## Desktop app

The desktop build is a [Wails v2](https://wails.io) program that shows the editor in
the system WebView and gives it native dialogs for saving, opening and exporting.

Prerequisites:

- Go 1.25+
- Node.js 20+
- Wails CLI v2: `go install github.com/wailsapp/wails/v2/cmd/wails@latest`
- Linux: `libgtk-3-dev` and `libwebkit2gtk-4.1-dev`

```bash
git clone https://github.com/katalystnord/tuistudio
cd tuistudio
make build         # wails build -tags webkit2_41, output in build/bin/
make deb           # Debian package in build/deb/
make appimage      # AppImage in build/appimage/
make dev           # window with hot reload
make test
```

`make packages` needs only Docker: it builds the Linux binary, the `.deb` and
the AppImage in a Debian 12 image (`scripts/linux-build.Dockerfile`), as the
release workflow does, so they run on any distro with glibc 2.36 or newer.
The `.deb` was checked to install on Debian 12, Debian 13 and Ubuntu 24.04.
The AppImage carries GTK and WebKitGTK with it and was checked to start on
Debian 13 with neither installed; like every AppImage it expects the
desktop's own X11, Wayland, font and OpenGL libraries.

`-tags webkit2_41` selects the WebKitGTK 4.1 ABI used by Ubuntu 22.04+, Debian 12+,
Fedora 40+, Arch and openSUSE, and is ignored elsewhere. `wails doctor` reports
libwebkit as missing on 4.1-only systems; the build works regardless.

A plain `go build` fails on a fresh checkout because `main.go` embeds `web/dist`,
which only exists after the frontend build. `wails build` runs that build first.

## Releases

Pushing a `v*` tag runs `.github/workflows/release.yml`, which publishes a GitHub
release with a Linux binary, a `.deb`, an AppImage, a Windows `.exe` and
installer, and an unsigned macOS app. The macOS app needs "Open Anyway" in System Settings >
Privacy & Security on first launch.

## How the desktop app works

```
main.go                 window options; embeds web/dist and the icon
desktop.go              Desktop: the Go methods the page can call
web/src/utils/desktop.ts
                        typed wrapper around them; the only caller
```

Wails binds `Desktop` into the page as `window.go.main.Desktop`. The editor's file
code (`fileOps.ts`, `downloadManager.ts`, `ExportPanel.tsx`) checks `isDesktop()`
and calls the wrapper directly; in a browser nothing changes.

| Method | Used for |
|---|---|
| `OpenDesign()` | Open `.tui`; it becomes the open design |
| `StartupDesign()` | The `.tui` named on the command line, if any |
| `SaveDesign(path, content)` | Ctrl+S: write the open design |
| `SaveDesignAs(name, content)` | Ctrl+Shift+S: save dialog, then it becomes the open design |
| `CloseDesign()` | New design: forget the open file |
| `AskReload(name)` | The file changed on disk while there are unsaved changes |
| `SaveTextAs(name, types, content)` | Export when no folder is set |
| `ChooseFolder(title)` | Settings, default download folder |
| `WriteIntoFolder(folder, name, content)` | Export into that folder |
| `ShowMessage(title, message)` | Error messages |

Cancelling a dialog returns an empty result, not an error. `WriteIntoFolder` only
accepts a bare filename, so the page cannot write outside the folder the user
chose. On desktop the folder is stored as a path, so it survives a restart.

Clipboard and external links use the Wails runtime (`ClipboardSetText`,
`BrowserOpenURL`).

Project files are `.tui` JSON: version, theme and the component tree.

## History

The original `jalonsogo/tui-studio` repository by Javier Alonso was deleted. The
editor in `web/` comes from a surviving mirror and is unchanged apart from fixes
made here. The desktop app was rewritten from scratch in September 2026,
replacing the author's earlier shell, which had no licence. That shell is not part
of this repository or its history. See [CLAUDE.md](CLAUDE.md) for details.

## Licence

MIT. `web/LICENSE` covers the editor ("TUI Designer Contributors"); `LICENSE`
covers everything else in the tree.
