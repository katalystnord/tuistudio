#!/usr/bin/env bash
# Build an AppImage for TUIStudio from build/bin/TUIStudio.
#
# The AppImage carries WebKitGTK and GTK with it, so it runs on distros that
# do not have them installed. Two things make WebKitGTK work from inside an
# AppImage:
#
# - WebKit starts helper programs (WebKitWebProcess, WebKitNetworkProcess)
#   from a directory compiled into libwebkit2gtk, under /usr. The copy in
#   the AppImage has every "/usr" replaced by "././" (same length), and
#   AppRun changes into $APPDIR/usr, so those paths lead to the bundled
#   helpers instead of the host's.
# - linuxdeploy-plugin-gtk bundles GTK's modules, schemas and loaders and
#   sets the variables GTK needs to find them.
#
# Run it on Debian 12 (scripts/linux-build.Dockerfile, as make appimage
# does), so the AppImage needs no newer glibc than that.
#
# Usage: scripts/build-appimage.sh [version]
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION="${1:-$(grep -m1 -oE '\[[0-9]+\.[0-9]+\.[0-9]+\]' web/CHANGELOG.md | tr -d '[]')}"
BIN="build/bin/TUIStudio"
OUT="build/appimage"
APPDIR="$OUT/AppDir"
TOOLS="$OUT/tools"
MULTIARCH="$(gcc -print-multiarch)"
WEBKIT="/usr/lib/$MULTIARCH/webkit2gtk-4.1"

# Pinned tool versions (checked 2026-12-09).
LINUXDEPLOY=https://github.com/linuxdeploy/linuxdeploy/releases/download/1-alpha-20251107-1/linuxdeploy-x86_64.AppImage
GTK_PLUGIN=https://raw.githubusercontent.com/linuxdeploy/linuxdeploy-plugin-gtk/7a3fbc31a9e5/linuxdeploy-plugin-gtk.sh
APPIMAGETOOL=https://github.com/AppImage/appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage
# Their SHA-256, checked before each use (downloaded 2026-12-09; the same
# files built the AppImage that was tested on Debian 13).
LINUXDEPLOY_SHA256=c20cd71e3a4e3b80c3483cef793cda3f4e990aca14014d23c544ca3ce1270b4d
GTK_PLUGIN_SHA256=b0f4cbc684a0103a9651f0955b635eaea0096b3a66c0f5a2c2aa337960375171
APPIMAGETOOL_SHA256=ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0

if [ ! -x "$BIN" ]; then
  echo "error: $BIN not found. Build it first: make build" >&2
  exit 1
fi
if [ ! -x "$WEBKIT/WebKitWebProcess" ]; then
  echo "error: $WEBKIT/WebKitWebProcess not found (install libwebkit2gtk-4.1-dev)" >&2
  exit 1
fi

# The tools are AppImages themselves; extracting them avoids needing FUSE
# (absent in containers).
export APPIMAGE_EXTRACT_AND_RUN=1
mkdir -p "$TOOLS"
fetch() {
  [ -s "$TOOLS/$2" ] || curl -fsSL -o "$TOOLS/$2" "$1"
  if ! echo "$3  $TOOLS/$2" | sha256sum -c --quiet -; then
    echo "error: $TOOLS/$2 does not have the pinned checksum; deleted, not run" >&2
    rm -f "$TOOLS/$2"
    exit 1
  fi
  chmod +x "$TOOLS/$2"
}
fetch "$LINUXDEPLOY" linuxdeploy "$LINUXDEPLOY_SHA256"
fetch "$GTK_PLUGIN" linuxdeploy-plugin-gtk "$GTK_PLUGIN_SHA256"
fetch "$APPIMAGETOOL" appimagetool "$APPIMAGETOOL_SHA256"
export PATH="$PWD/$TOOLS:$PATH"

rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin" "$APPDIR/usr/lib/$MULTIARCH"
install -m 0755 "$BIN" "$APPDIR/usr/bin/tuistudio"

# WebKit's helpers and its injected bundle, at the path the patched library
# will look for them.
cp -a "$WEBKIT" "$APPDIR/usr/lib/$MULTIARCH/"

cat > "$OUT/tuistudio.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=TUIStudio
GenericName=Terminal UI Designer
Comment=Design terminal user interfaces visually and export framework code
Exec=tuistudio %f
Icon=tuistudio
Terminal=false
Categories=Development;IDE;
StartupWMClass=TUIStudio
X-AppImage-Version=${VERSION}
DESKTOP
convert build/appicon.png -resize 256x256 "$OUT/tuistudio.png"

# The helpers are deployed as executables too, so their libraries come
# along.
helpers=()
for h in WebKitWebProcess WebKitNetworkProcess WebKitGPUProcess; do
  [ -x "$WEBKIT/$h" ] && helpers+=(--executable "$APPDIR/usr/lib/$MULTIARCH/webkit2gtk-4.1/$h")
done
DEPLOY_GTK_VERSION=3 linuxdeploy --appdir "$APPDIR" \
  --executable "$APPDIR/usr/bin/tuistudio" "${helpers[@]}" \
  --library "$WEBKIT/injected-bundle/libwebkit2gtkinjectedbundle.so" \
  --desktop-file "$OUT/tuistudio.desktop" --icon-file "$OUT/tuistudio.png" \
  --plugin gtk

# Make the bundled libwebkit2gtk look for its helpers inside the AppImage.
lib="$(find "$APPDIR/usr/lib" -maxdepth 1 -name 'libwebkit2gtk-4.1.so*' -type f | head -1)"
[ -n "$lib" ] || { echo "error: libwebkit2gtk-4.1 was not bundled" >&2; exit 1; }
sed -i -e 's#/usr#././#g' "$lib"

# AppRun: GTK's settings from the plugin's hook, the library path for
# WebKit's helpers, then into usr/ for the patched paths. A design named on
# the command line by a relative path is made absolute first, since the app
# then runs in usr/.
rm -f "$APPDIR/AppRun"
cat > "$APPDIR/AppRun" <<'APPRUN'
#!/bin/sh
APPDIR="$(dirname "$(readlink -f "$0")")"
export APPDIR
for hook in "$APPDIR"/apprun-hooks/*.sh; do
  [ -e "$hook" ] && . "$hook"
done
# WebKit's helper processes inherit this; their own library path does not
# reach usr/lib.
export LD_LIBRARY_PATH="$APPDIR/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
for arg do
  shift
  case "$arg" in
    /* | -*) ;;
    *) if [ -e "$arg" ] || [ "${arg%.tui}" != "$arg" ]; then arg="$PWD/$arg"; fi ;;
  esac
  set -- "$@" "$arg"
done
cd "$APPDIR/usr" || exit 1
exec "$APPDIR/usr/bin/tuistudio" "$@"
APPRUN
chmod 0755 "$APPDIR/AppRun"

ARCH=x86_64 VERSION="$VERSION" appimagetool --no-appstream "$APPDIR" "$OUT/TUIStudio-${VERSION}-x86_64.AppImage"
echo "built: $OUT/TUIStudio-${VERSION}-x86_64.AppImage"
