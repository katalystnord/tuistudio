#!/usr/bin/env bash
# Build a .deb for TUIStudio.
#
# `wails build` has no Linux packaging target; -nsis is Windows only. The
# upstream README advertised a .deb and the release workflow expected one, but
# nothing ever produced it, which is likely why the Linux CI job was dropped.
# This script fills that gap with dpkg-deb.
#
# Usage: scripts/build-deb.sh [version]
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION="${1:-$(grep -m1 -oE '\[[0-9]+\.[0-9]+\.[0-9]+\]' web/CHANGELOG.md | tr -d '[]')}"
ARCH="$(dpkg --print-architecture)"
BIN="build/bin/TUIStudio"
STAGE="build/deb/tuistudio_${VERSION}_${ARCH}"

if [ ! -x "$BIN" ]; then
  echo "error: $BIN not found. Build it first:" >&2
  echo "  wails build -tags webkit2_41" >&2
  exit 1
fi

rm -rf "$STAGE"
mkdir -p "$STAGE/DEBIAN" \
         "$STAGE/usr/bin" \
         "$STAGE/usr/share/applications" \
         "$STAGE/usr/share/mime/packages" \
         "$STAGE/usr/share/icons/hicolor/512x512/apps" \
         "$STAGE/usr/share/doc/tuistudio"

install -m 0755 "$BIN" "$STAGE/usr/bin/tuistudio"

# 1024x1024 source icon; hicolor tops out at 512 for a normal theme install.
if command -v convert >/dev/null 2>&1; then
  convert build/appicon.png -resize 512x512 "$STAGE/usr/share/icons/hicolor/512x512/apps/tuistudio.png"
else
  install -m 0644 build/appicon.png "$STAGE/usr/share/icons/hicolor/512x512/apps/tuistudio.png"
fi

cat > "$STAGE/usr/share/applications/tuistudio.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=TUIStudio
GenericName=Terminal UI Designer
Comment=Design terminal user interfaces visually and export framework code
Exec=tuistudio %f
Icon=tuistudio
Terminal=false
Categories=Development;IDE;
MimeType=application/x-tui;
StartupWMClass=TUIStudio
DESKTOP

# The .tui type the desktop file names, so a file manager opens a design in
# TUIStudio. dpkg triggers in shared-mime-info and desktop-file-utils update
# their databases on install; no maintainer script needed.
cat > "$STAGE/usr/share/mime/packages/tuistudio.xml" <<'MIME'
<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
  <mime-type type="application/x-tui">
    <sub-class-of type="application/json"/>
    <comment>TUIStudio design</comment>
    <glob pattern="*.tui"/>
  </mime-type>
</mime-info>
MIME
chmod 0644 "$STAGE/usr/share/mime/packages/tuistudio.xml"

{
  echo "TUIStudio desktop app (everything outside web/):"
  echo
  cat LICENSE
  echo
  echo "TUIStudio editor (web/):"
  echo
  cat web/LICENSE
} > "$STAGE/usr/share/doc/tuistudio/copyright"
chmod 0644 "$STAGE/usr/share/doc/tuistudio/copyright"

cat > "$STAGE/DEBIAN/control" <<CONTROL
Package: tuistudio
Version: ${VERSION}
Section: devel
Priority: optional
Architecture: ${ARCH}
Depends: libgtk-3-0, libwebkit2gtk-4.1-0
Maintainer: David Sandquist <david@katalystnord.com>
Description: Visual designer for terminal user interfaces
 TUIStudio is a visual editor for designing terminal user interfaces.
 Drag components onto a canvas, arrange them with a layout engine, see a
 live ANSI preview, and export code for OpenTUI, Ink, BubbleTea, Blessed,
 Textual or Ratatui.
 .
 This package contains the Wails desktop build, which adds native file
 dialogs to the editor.
CONTROL

dpkg-deb --build --root-owner-group "$STAGE" >/dev/null
echo "built: ${STAGE}.deb"
