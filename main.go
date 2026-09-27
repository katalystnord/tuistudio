// Command tuistudio is the desktop build of TUIStudio: the web editor in
// web/ running in a native window, with native file dialogs.
package main

import (
	"embed"
	"io/fs"
	"log"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

// web/dist only exists after the frontend build. `wails build` runs it
// first; a bare `go build` on a fresh checkout fails here.
//
//go:embed all:web/dist
var webDist embed.FS

//go:embed build/appicon.png
var icon []byte

// Matches the editor's dark background so the window does not flash
// white before the page paints.
var background = &options.RGBA{R: 17, G: 17, B: 17, A: 255}

func main() {
	site, err := fs.Sub(webDist, "web/dist")
	if err != nil {
		log.Fatal(err)
	}

	desktop := &Desktop{}

	err = wails.Run(&options.App{
		Title:            "TUIStudio",
		Width:            1400,
		Height:           900,
		MinWidth:         900,
		MinHeight:        600,
		BackgroundColour: background,
		AssetServer:      &assetserver.Options{Assets: site},
		OnStartup:        desktop.startup,
		Bind:             []interface{}{desktop},

		Linux: &linux.Options{
			Icon: icon,
			// Must match StartupWMClass in the .desktop file written by
			// scripts/build-deb.sh, or the dock shows a generic icon.
			ProgramName: "TUIStudio",
			// What Wails uses when Linux options are nil; see wails#2977.
			WebviewGpuPolicy: linux.WebviewGpuPolicyNever,
		},
		Mac: &mac.Options{
			Appearance: mac.NSAppearanceNameDarkAqua,
			About: &mac.AboutInfo{
				Title:   "TUIStudio",
				Message: "Visual designer for terminal user interfaces.\n\nhttps://github.com/katalystnord/tuistudio",
				Icon:    icon,
			},
		},
		Windows: &windows.Options{
			Theme: windows.Dark,
		},
	})
	if err != nil {
		log.Fatal(err)
	}
}
