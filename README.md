# TUIStudio

A visual designer for terminal user interfaces. Drag components onto a canvas,
arrange them with a real layout engine, see a live ANSI preview, and export working
code for the TUI framework of your choice.

It runs as a web app, or as a desktop app with native file dialogs.

## Export targets

OpenTUI (React), Ink (React), BubbleTea (Go), Blessed (JS), Textual (Python) and
Ratatui (Rust), plus plain ASCII text and HTML.

`tview-go` is declared in `web/src/types/export.ts` but not implemented; picking it
returns an "Unsupported export format" comment.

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
| `SaveTextAs(name, types, content)` | Save `.tui`; export when no folder is set |
| `OpenText(types)` | Open `.tui` |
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
