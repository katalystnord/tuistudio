package main

import (
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

// events collects what the watcher sends to the page.
type events struct {
	mu  sync.Mutex
	got []OpenedFile
}

func (e *events) emit(name string, data ...interface{}) {
	if name != DesignChanged || len(data) != 1 {
		return
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	e.got = append(e.got, data[0].(OpenedFile))
}

func (e *events) list() []OpenedFile {
	e.mu.Lock()
	defer e.mu.Unlock()
	return append([]OpenedFile(nil), e.got...)
}

func watched(t *testing.T) (*designFile, *events, string) {
	t.Helper()
	watchInterval = 20 * time.Millisecond
	path := filepath.Join(t.TempDir(), "a.tui")
	if err := os.WriteFile(path, []byte("one"), 0o644); err != nil {
		t.Fatal(err)
	}
	ev := &events{}
	f := &designFile{emit: ev.emit}
	f.track(path, []byte("one"))
	t.Cleanup(f.close)
	return f, ev, path
}

// settle waits for a few watch rounds.
func settle() { time.Sleep(150 * time.Millisecond) }

func TestAChangeOnDiskIsSentToThePage(t *testing.T) {
	_, ev, path := watched(t)
	settle()
	if n := len(ev.list()); n != 0 {
		t.Fatalf("%d events before any change", n)
	}
	if err := os.WriteFile(path, []byte("two"), 0o644); err != nil {
		t.Fatal(err)
	}
	settle()
	got := ev.list()
	if len(got) != 1 || got[0].Content != "two" || got[0].Path != path {
		t.Fatalf("got %+v, want one event with the new content", got)
	}
}

func TestTheAppsOwnSaveIsNotAChange(t *testing.T) {
	f, ev, path := watched(t)
	if _, err := f.write("saved"); err != nil {
		t.Fatal(err)
	}
	settle()
	if got := ev.list(); len(got) != 0 {
		t.Fatalf("own save reported as a change: %+v", got)
	}
	if data, _ := os.ReadFile(path); string(data) != "saved" {
		t.Fatalf("file has %q", data)
	}
}

func TestOnlyTheOpenDesignIsWatched(t *testing.T) {
	f, ev, first := watched(t)
	second := filepath.Join(filepath.Dir(first), "b.tui")
	if err := os.WriteFile(second, []byte("b"), 0o644); err != nil {
		t.Fatal(err)
	}
	f.track(second, []byte("b"))
	if err := os.WriteFile(first, []byte("changed"), 0o644); err != nil {
		t.Fatal(err)
	}
	settle()
	if got := ev.list(); len(got) != 0 {
		t.Fatalf("a file no longer open was reported: %+v", got)
	}
}

func TestSavingWithNoOpenDesignFails(t *testing.T) {
	f := &designFile{}
	if _, err := f.write("x"); err == nil {
		t.Fatal("wrote with no open design")
	}
}
