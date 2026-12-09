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
	path := filepath.Join(t.TempDir(), "a.tui")
	if err := os.WriteFile(path, []byte("one"), 0o644); err != nil {
		t.Fatal(err)
	}
	ev := &events{}
	f := &designFile{emit: ev.emit, every: 20 * time.Millisecond}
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

// A save the app makes just after a watch round has read the file is not
// sent back to the page as a change. The watcher used to read outside the
// lock: it read the file, the app saved new content and noted it as its own,
// then the watcher compared its now stale read with that and sent the old
// design to the page.
func TestASaveRightAfterAReadIsNotAChange(t *testing.T) {
	path := filepath.Join(t.TempDir(), "a.tui")
	if err := os.WriteFile(path, []byte("one"), 0o644); err != nil {
		t.Fatal(err)
	}
	ev := &events{}
	stop := make(chan struct{})
	f := &designFile{emit: ev.emit, path: path, known: []byte("one"), stop: stop}
	saved := make(chan struct{})
	f.afterRead = func() {
		f.afterRead = nil
		go func() {
			if _, err := f.write("two"); err != nil {
				t.Error(err)
			}
			close(saved)
		}()
		time.Sleep(50 * time.Millisecond) // the save runs now, unless it must wait for the lock
	}
	f.poll(path, stop, []byte("one")) // the previous round read "one" too
	<-saved
	if got := ev.list(); len(got) != 0 {
		t.Fatalf("a stale read was sent as a change: %q", got[0].Content)
	}
}

// A file another program is still writing is sent only once it stops
// changing: two watch rounds in a row must read the same bytes.
func TestAHalfWrittenFileIsNotSent(t *testing.T) {
	path := filepath.Join(t.TempDir(), "a.tui")
	ev := &events{}
	stop := make(chan struct{})
	f := &designFile{emit: ev.emit, path: path, known: []byte("one"), stop: stop}
	poll := func(seen []byte, content string) []byte {
		if content != "" {
			if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		next, ok := f.poll(path, stop, seen)
		if !ok {
			t.Fatal("the watch ended")
		}
		return next
	}
	seen := poll(nil, `{"version": "1", "tr`)
	seen = poll(seen, `{"version": "1", "tree": {}}`)
	if got := ev.list(); len(got) != 0 {
		t.Fatalf("sent before the file settled: %q", got[0].Content)
	}
	poll(seen, "")
	got := ev.list()
	if len(got) != 1 || got[0].Content != `{"version": "1", "tree": {}}` {
		t.Fatalf("after it settled: %+v", got)
	}
}

// A save replaces the file in one step: no temporary file is left behind and
// the file keeps its permissions.
func TestWriteFileAtomic(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "a.tui")
	if err := os.WriteFile(path, []byte("old"), 0o640); err != nil {
		t.Fatal(err)
	}
	if err := writeFileAtomic(path, []byte("new")); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(path); string(got) != "new" {
		t.Fatalf("content %q", got)
	}
	if info, _ := os.Stat(path); info.Mode().Perm() != 0o640 {
		t.Fatalf("mode %v", info.Mode().Perm())
	}
	if entries, _ := os.ReadDir(dir); len(entries) != 1 {
		t.Fatalf("left behind: %v", entries)
	}
}

// Native dialogs: on Linux a % is not read as a printf directive, and the
// reload question never makes "load and drop my changes" the default.
func TestDialogs(t *testing.T) {
	if got := dialogText("linux", "50% done.tui"); got != "50%% done.tui" {
		t.Errorf("linux: %q", got)
	}
	if got := dialogText("windows", "50% done.tui"); got != "50% done.tui" {
		t.Errorf("windows: %q", got)
	}
	for _, goos := range []string{"windows", "linux"} {
		q := reloadQuestion(goos, "a.tui")
		if q.DefaultButton != "No" || len(q.Buttons) != 0 {
			t.Errorf("%s: default %q, buttons %v", goos, q.DefaultButton, q.Buttons)
		}
	}
	if q := reloadQuestion("darwin", "a.tui"); q.DefaultButton != "Keep mine" {
		t.Errorf("darwin: default %q", q.DefaultButton)
	}
}

// The page names the file it has open when it saves. Opening a file the page
// then rejects (not a valid design) leaves Go watching that file; saving
// must still go to the page's file, not over the rejected one. A file the
// user never chose is refused.
func TestSaveGoesToThePagesFile(t *testing.T) {
	dir := t.TempDir()
	a, b := filepath.Join(dir, "a.tui"), filepath.Join(dir, "b.tui")
	for _, p := range []string{a, b} {
		if err := os.WriteFile(p, []byte("was "+filepath.Base(p)), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	f := &designFile{every: time.Hour}
	t.Cleanup(f.close)
	f.track(a, []byte("was a.tui")) // opened and loaded
	f.track(b, []byte("was b.tui")) // opened, but the page rejected it
	if _, err := f.saveTo(a, "saved"); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(a); string(got) != "saved" {
		t.Errorf("a.tui holds %q", got)
	}
	if got, _ := os.ReadFile(b); string(got) != "was b.tui" {
		t.Errorf("the rejected file was overwritten: %q", got)
	}
	if _, err := f.saveTo(filepath.Join(dir, "other.tui"), "x"); err == nil {
		t.Error("saved to a file the user never chose")
	}
}
