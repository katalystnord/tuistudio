package main

import (
	"os"
	"path/filepath"
	"strings"
)

// writeFileAtomic replaces path with data in one step: it writes a temporary
// file beside it and renames that over it, so the file is never seen half
// written (by the design watcher, an agent, or after a crash). A file that
// exists keeps its permissions.
func writeFileAtomic(path string, data []byte) error {
	mode := os.FileMode(0o644)
	if info, err := os.Stat(path); err == nil {
		mode = info.Mode().Perm()
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+".*.tmp")
	if err != nil {
		return err
	}
	name := tmp.Name()
	defer os.Remove(name) // a no-op once renamed
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Chmod(name, mode); err != nil {
		return err
	}
	return os.Rename(name, path)
}

// dialogText makes text safe for a native message box. On Linux, Wails 2.16
// hands the message to gtk_message_dialog_new as its printf format
// (internal/frontend/desktop/linux/window.c), so a % in a file name or an
// error would be read as a format directive.
func dialogText(goos, text string) string {
	if goos == "linux" {
		return strings.ReplaceAll(text, "%", "%%")
	}
	return text
}
