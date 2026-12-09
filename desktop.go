package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	goruntime "runtime"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Desktop is bound into the page as window.go.main.Desktop. Every exported
// method becomes a Promise-returning function there; web/src/utils/desktop.ts
// is the only caller.
//
// Cancelling a dialog is not an error: methods return an empty path instead.
type Desktop struct {
	ctx context.Context
	// The open design file (design.go).
	design designFile
}

func (d *Desktop) startup(ctx context.Context) {
	d.ctx = ctx
	d.design.emit = func(name string, data ...interface{}) { runtime.EventsEmit(ctx, name, data...) }
}

// FileType describes one entry in a dialog's file-type list.
type FileType struct {
	Label string `json:"label"`
	// Semicolon-separated globs, e.g. "*.tui" or "*.tsx;*.ts".
	Pattern string `json:"pattern"`
}

// OpenedFile is what OpenText returns. Path is empty if the user cancelled.
type OpenedFile struct {
	Path    string `json:"path"`
	Content string `json:"content"`
}

func dialogFilters(types []FileType) []runtime.FileFilter {
	filters := make([]runtime.FileFilter, 0, len(types)+1)
	for _, t := range types {
		filters = append(filters, runtime.FileFilter{DisplayName: t.Label, Pattern: t.Pattern})
	}
	return append(filters, runtime.FileFilter{DisplayName: "All files", Pattern: "*"})
}

// SaveTextAs asks where to save, then writes content there. It returns the
// chosen path.
func (d *Desktop) SaveTextAs(suggestedName string, types []FileType, content string) (string, error) {
	path, err := runtime.SaveFileDialog(d.ctx, runtime.SaveDialogOptions{
		Title:                "Save",
		DefaultFilename:      suggestedName,
		Filters:              dialogFilters(types),
		CanCreateDirectories: true,
	})
	if err != nil || path == "" {
		return "", err
	}
	if err := writeFileAtomic(path, []byte(content)); err != nil {
		return "", err
	}
	return path, nil
}

// OpenText asks for a file and returns its contents.
func (d *Desktop) OpenText(types []FileType) (OpenedFile, error) {
	path, err := runtime.OpenFileDialog(d.ctx, runtime.OpenDialogOptions{
		Title:   "Open",
		Filters: dialogFilters(types),
	})
	if err != nil || path == "" {
		return OpenedFile{}, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return OpenedFile{}, err
	}
	return OpenedFile{Path: path, Content: string(data)}, nil
}

// ChooseFolder asks for a folder and returns its path.
func (d *Desktop) ChooseFolder(title string) (string, error) {
	return runtime.OpenDirectoryDialog(d.ctx, runtime.OpenDialogOptions{
		Title:                title,
		CanCreateDirectories: true,
	})
}

// WriteIntoFolder writes content to a file directly inside folder, replacing
// any existing file of that name. name must be a bare filename: the page can
// only write into a folder the user picked, never elsewhere on disk.
func (d *Desktop) WriteIntoFolder(folder, name, content string) error {
	// A colon would name an alternate data stream on Windows.
	if name == "" || name == "." || name == ".." || strings.ContainsAny(name, `/\:`) {
		return fmt.Errorf("not a plain filename: %q", name)
	}
	if !filepath.IsAbs(folder) {
		return fmt.Errorf("not an absolute folder path: %q", folder)
	}
	info, err := os.Stat(folder)
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return errors.New(folder + " is not a folder")
	}
	return writeFileAtomic(filepath.Join(folder, name), []byte(content))
}

// ShowMessage shows a native message box, so the page's error messages look
// like the rest of the native dialogs instead of a webview alert().
func (d *Desktop) ShowMessage(title, message string) error {
	_, err := runtime.MessageDialog(d.ctx, runtime.MessageDialogOptions{
		Type:    runtime.InfoDialog,
		Title:   title,
		Message: dialogText(goruntime.GOOS, message),
	})
	return err
}
