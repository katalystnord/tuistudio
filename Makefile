.PHONY: build dev deb test web clean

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

# The Go tests embed web/dist, so the frontend is built first.
test: web
	go test -tags $(TAGS) ./...

web:
	cd web && npm ci && npm run build

clean:
	rm -rf build/bin build/deb web/dist
