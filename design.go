package main

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	goruntime "runtime"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// The design file the editor has open: Save writes back to it, and a change
// made by someone else (a coding agent, a text editor, git) is sent to the
// page as the "design:changed" event, so the canvas follows the file.

// DesignChanged is the event the page receives when the open design file
// changes on disk; its data is an OpenedFile.
const DesignChanged = "design:changed"

// How often the open design file is checked for changes.
const watchInterval = 500 * time.Millisecond

type designFile struct {
	mu   sync.Mutex
	path string
	// Every file the user opened or chose through a native dialog, or named
	// on the command line: the only files SaveDesign may write.
	chosen map[string]bool
	// The content last read or written by the app: a change to anything
	// else is someone else's.
	known []byte
	stop  chan struct{}
	// How often to check the file; watchInterval when zero (tests set it).
	every time.Duration
	// Called by poll just after it reads the file; only tests set it.
	afterRead func()
	// Sends an event to the page (runtime.EventsEmit; replaced in tests).
	emit func(name string, data ...interface{})
}

// track makes path the open design, with content as what the app last saw,
// and starts watching it.
func (f *designFile) track(path string, content []byte) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.stop != nil {
		close(f.stop)
	}
	if f.chosen == nil {
		f.chosen = map[string]bool{}
	}
	f.chosen[path] = true
	f.path, f.known, f.stop = path, content, make(chan struct{})
	every := f.every
	if every == 0 {
		every = watchInterval
	}
	go f.watch(path, f.stop, every)
}

func (f *designFile) watch(path string, stop chan struct{}, every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	var seen []byte
	for {
		select {
		case <-stop:
			return
		case <-t.C:
		}
		var ok bool
		if seen, ok = f.poll(path, stop, seen); !ok {
			return
		}
	}
}

// poll is one watch round. It reads the file under the lock, so a save by
// the app (which holds it while writing and noting what it wrote) is never
// half seen, nor seen as old content afterwards. A change by someone else is
// sent only once two rounds in a row read the same bytes, so a file another
// program is still writing is not sent half written. seen is the previous
// round's read; poll returns this round's, and false once the watch is over.
func (f *designFile) poll(path string, stop chan struct{}, seen []byte) ([]byte, bool) {
	f.mu.Lock()
	if f.stop != stop {
		f.mu.Unlock()
		return nil, false
	}
	data, err := os.ReadFile(path)
	if err != nil {
		// Missing for a moment while an editor replaces it, or gone.
		f.mu.Unlock()
		return nil, true
	}
	if f.afterRead != nil {
		f.afterRead()
	}
	changed := !bytes.Equal(data, f.known) && bytes.Equal(data, seen)
	if changed {
		f.known = data
	}
	f.mu.Unlock()
	if changed && f.emit != nil {
		f.emit(DesignChanged, OpenedFile{Path: path, Content: string(data)})
	}
	return data, true
}

// saveTo makes path the open design if it is not, then saves content to it.
// path must be a file the user chose: the page names the file it has open
// (it may have rejected a file it was given since), but cannot write
// anywhere else.
func (f *designFile) saveTo(path, content string) (string, error) {
	f.mu.Lock()
	open, chosen := f.path, f.chosen[path]
	f.mu.Unlock()
	if path != open {
		if !chosen {
			return "", errors.New(path + " was not opened in the editor")
		}
		data, err := os.ReadFile(path)
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return "", err
		}
		f.track(path, data)
	}
	return f.write(content)
}

// write saves content to the open design.
func (f *designFile) write(content string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.path == "" {
		return "", errors.New("no design file is open")
	}
	if err := writeFileAtomic(f.path, []byte(content)); err != nil {
		return "", err
	}
	f.known = []byte(content)
	return f.path, nil
}

func (f *designFile) close() {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.stop != nil {
		close(f.stop)
		f.stop = nil
	}
	f.path, f.known = "", nil
}

var tuiFile = []FileType{{Label: "TUI Studio File", Pattern: "*.tui"}}

// OpenDesign asks for a .tui file, reads it and makes it the open design.
func (d *Desktop) OpenDesign() (OpenedFile, error) {
	path, err := runtime.OpenFileDialog(d.ctx, runtime.OpenDialogOptions{
		Title:   "Open",
		Filters: dialogFilters(tuiFile),
	})
	if err != nil || path == "" {
		return OpenedFile{}, err
	}
	return d.openDesign(path)
}

func (d *Desktop) openDesign(path string) (OpenedFile, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return OpenedFile{}, err
	}
	d.design.track(path, data)
	return OpenedFile{Path: path, Content: string(data)}, nil
}

// StartupDesign is the .tui file named on the command line (`tuistudio
// design.tui`, or a file manager's "Open with"), opened; empty if none.
func (d *Desktop) StartupDesign() (OpenedFile, error) {
	for _, arg := range os.Args[1:] {
		if strings.HasSuffix(strings.ToLower(arg), ".tui") {
			abs, err := filepath.Abs(arg)
			if err != nil {
				return OpenedFile{}, err
			}
			return d.openDesign(abs)
		}
	}
	return OpenedFile{}, nil
}

// SaveDesign writes content to path, the design the page has open, and
// returns the path. path must be a file the user opened or saved through a
// native dialog or named on the command line.
func (d *Desktop) SaveDesign(path, content string) (string, error) {
	return d.design.saveTo(path, content)
}

// SaveDesignAs asks where to save, writes content there and makes it the
// open design. Returns the path, or "" if cancelled.
func (d *Desktop) SaveDesignAs(suggestedName, content string) (string, error) {
	path, err := d.SaveTextAs(suggestedName, tuiFile, content)
	if err != nil || path == "" {
		return path, err
	}
	d.design.track(path, []byte(content))
	return path, nil
}

// CloseDesign forgets the open design (a new, unsaved design follows).
func (d *Desktop) CloseDesign() {
	d.design.close()
}

// AskReload asks whether to load the design again from disk, dropping the
// editor's unsaved changes.
func (d *Desktop) AskReload(path string) (bool, error) {
	answer, err := runtime.MessageDialog(d.ctx, reloadQuestion(goruntime.GOOS, filepath.Base(path)))
	return answer == "Load" || answer == "Yes", err
}

// reloadQuestion is AskReload's dialog. Only macOS shows custom button
// labels; Windows and Linux show Yes and No, and Windows makes Yes the
// default unless told "No", so there Yes means Load and No is the default:
// pressing Enter never drops unsaved work.
func reloadQuestion(goos, name string) runtime.MessageDialogOptions {
	if goos == "darwin" {
		return runtime.MessageDialogOptions{
			Type:          runtime.QuestionDialog,
			Title:         "TUIStudio",
			Message:       name + " changed on disk. Load it and lose your unsaved changes?",
			Buttons:       []string{"Load", "Keep mine"},
			DefaultButton: "Keep mine",
			CancelButton:  "Keep mine",
		}
	}
	return runtime.MessageDialogOptions{
		Type:          runtime.QuestionDialog,
		Title:         "TUIStudio",
		Message:       dialogText(goos, name+" changed on disk. Load it from disk and lose your unsaved changes?"),
		DefaultButton: "No",
	}
}
