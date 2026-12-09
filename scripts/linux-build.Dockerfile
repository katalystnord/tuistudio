# The Linux build environment: Debian 12, so the binary, .deb and AppImage
# need no newer glibc than Debian 12's (2.36). The release workflow uses the
# same base. Build it with `make packages`, which runs everything in it.
FROM node:22-bookworm

ARG GO_VERSION=1.26.8
RUN apt-get update -qq \
 && apt-get install -y -qq --no-install-recommends \
      build-essential pkg-config libgtk-3-dev libwebkit2gtk-4.1-dev \
      file desktop-file-utils imagemagick nsis \
 && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL "https://go.dev/dl/go${GO_VERSION}.linux-amd64.tar.gz" | tar -C /usr/local -xz
ENV PATH=/usr/local/go/bin:$PATH
# The Wails CLI matching go.mod's library (the Makefile passes it).
ARG WAILS_VERSION
RUN GOBIN=/usr/local/bin go install "github.com/wailsapp/wails/v2/cmd/wails@${WAILS_VERSION}" \
 && go clean -cache -modcache
# Writable caches for a build run as the calling user (make packages).
ENV GOPATH=/cache/go GOCACHE=/cache/go-build npm_config_cache=/cache/npm HOME=/cache/home
