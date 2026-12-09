package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestWriteIntoFolder(t *testing.T) {
	d := &Desktop{}
	dir := t.TempDir()

	if err := d.WriteIntoFolder(dir, "tui-design.go", "package main\n"); err != nil {
		t.Fatalf("plain filename: %v", err)
	}
	got, err := os.ReadFile(filepath.Join(dir, "tui-design.go"))
	if err != nil || string(got) != "package main\n" {
		t.Fatalf("read back %q, %v", got, err)
	}

	// Overwrites, as the browser version does.
	if err := d.WriteIntoFolder(dir, "tui-design.go", "v2"); err != nil {
		t.Fatalf("overwrite: %v", err)
	}
	if got, _ := os.ReadFile(filepath.Join(dir, "tui-design.go")); string(got) != "v2" {
		t.Fatalf("overwrite read back %q", got)
	}

	for _, name := range []string{"", ".", "..", "../escape.txt", "sub/file.txt", `sub\file.txt`, "/etc/passwd", "a.txt:stream"} {
		if err := d.WriteIntoFolder(dir, name, "x"); err == nil {
			t.Errorf("name %q was accepted", name)
		}
	}

	if err := d.WriteIntoFolder("relative/dir", "a.txt", "x"); err == nil {
		t.Error("relative folder was accepted")
	}
	if err := d.WriteIntoFolder(filepath.Join(dir, "missing"), "a.txt", "x"); err == nil {
		t.Error("missing folder was accepted")
	}
	if err := d.WriteIntoFolder(filepath.Join(dir, "tui-design.go"), "a.txt", "x"); err == nil {
		t.Error("file used as folder was accepted")
	}

	entries, _ := os.ReadDir(dir)
	if len(entries) != 1 {
		t.Errorf("expected only tui-design.go in %s, found %d entries", dir, len(entries))
	}
}
