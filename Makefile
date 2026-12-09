.PHONY: build dev deb appimage packages linux-packages test web clean

# webkit2_41 selects the WebKitGTK 4.1 ABI (Ubuntu 22.04+, Debian 12+, Fedora
# 40+, Arch, openSUSE). It is ignored on macOS and Windows.
TAGS ?= webkit2_41

build:
	wails build -tags $(TAGS)

# Runs Vite itself (wails.json frontend:dev:watcher) and opens the window.
dev:
	wails dev -tags $(TAGS) -frontenddevserverurl http://localhost:5173

deb: build
	scripts/build-deb.sh

appimage: build
	scripts/build-appimage.sh

# The Linux binary, .deb and AppImage, built in Debian 12 (as the release
# workflow does) so they need no newer glibc than 2.36. Needs only Docker
# (the Wails version is read from go.mod, so no Go on the host);
# output in build/bin, build/deb and build/appimage.
BUILD_IMAGE = tuistudio-linux-build
BUILD_CACHE = $(HOME)/.cache/tuistudio-build
packages:
	docker build -q -t $(BUILD_IMAGE) -f scripts/linux-build.Dockerfile \
	  --build-arg WAILS_VERSION=$$(awk '{for (i = 1; i < NF; i++) if ($$i == "github.com/wailsapp/wails/v2") print $$(i + 1)}' go.mod) scripts
	mkdir -p $(BUILD_CACHE)
	docker run --rm --user $$(id -u):$$(id -g) -v $(CURDIR):/src -v $(BUILD_CACHE):/cache -w /src \
	  $(BUILD_IMAGE) make linux-packages

linux-packages: build
	scripts/build-deb.sh
	scripts/build-appimage.sh

# The Go tests embed web/dist, so the frontend is built first.
test: web
	cd web && npm test
	go test -tags $(TAGS) ./...

web:
	cd web && npm ci && npm run build

clean:
	rm -rf build/bin build/deb build/appimage web/dist
