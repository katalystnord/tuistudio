package main

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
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
var watchInterval = 500 * time.Millisecond

type designFile struct {
	mu   sync.Mutex
	path string
	// The content last read or written by the app: a change to anything
	// else is someone else's.
	known []byte
	stop  chan struct{}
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
	f.path, f.known, f.stop = path, content, make(chan struct{})
	go f.watch(path, f.stop)
}

func (f *designFile) watch(path string, stop chan struct{}) {
	t := time.NewTicker(watchInterval)
	defer t.Stop()
	for {
		select {
		case <-stop:
			return
		case <-t.C:
		}
		data, err := os.ReadFile(path)
		if err != nil {
			// Missing for a moment while an editor replaces it, or gone.
			continue
		}
		f.mu.Lock()
		changed := f.path == path && !bytes.Equal(data, f.known)
		if changed {
			f.known = data
		}
		f.mu.Unlock()
		if changed && f.emit != nil {
			f.emit(DesignChanged, OpenedFile{Path: path, Content: string(data)})
		}
	}
}

// write saves content to the open design.
func (f *designFile) write(content string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.path == "" {
		return "", errors.New("no design file is open")
	}
	if err := os.WriteFile(f.path, []byte(content), 0o644); err != nil {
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

// SaveDesign writes content to the open design and returns its path.
func (d *Desktop) SaveDesign(content string) (string, error) {
	return d.design.write(content)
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
	answer, err := runtime.MessageDialog(d.ctx, runtime.MessageDialogOptions{
		Type:          runtime.QuestionDialog,
		Title:         "TUIStudio",
		Message:       filepath.Base(path) + " changed on disk. Load it and lose your unsaved changes?",
		Buttons:       []string{"Load", "Keep mine"},
		DefaultButton: "Keep mine",
		CancelButton:  "Keep mine",
	})
	return answer == "Load" || answer == "Yes", err
}
