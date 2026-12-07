#!/usr/bin/env bash
#
# Builds the DIS beta (element.io/dis-beta) for macOS on a Mac, from this checkout:
# Element Web with its changes, then the desktop app around it, as a dmg and a zip in apps/desktop/dist.
# The same steps as .github/workflows/build_dis_beta_macos.yaml.
#
# Usage: apps/desktop/scripts/build-dis-beta-mac.sh [universal|arm64|x64]
#   universal (default) runs on Intel and Apple Silicon Macs, arm64 and x64 build for one of them only.
#
# Needs: the Xcode command line tools (xcode-select --install), Node.js (the version in .node-version)
# and pnpm (npm install -g pnpm; it switches to the version the repository asks for by itself).
#
# The build is not signed nor notarised: on first launch macOS asks to confirm opening it (right click, Open).

set -euo pipefail

ARCH="${1:-universal}"
case "$ARCH" in
    universal | arm64 | x64) ;;
    *)
        echo "Unknown architecture '$ARCH': use universal, arm64 or x64" >&2
        exit 1
        ;;
esac

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
CONFIG_DIR="element.io/dis-beta"
cd "$ROOT"

fail() {
    echo "$1" >&2
    exit 1
}

[ "$(uname -s)" = "Darwin" ] || fail "This script builds the macOS app and has to run on a Mac."
xcode-select -p > /dev/null 2>&1 || fail "Install the Xcode command line tools first: xcode-select --install"
command -v node > /dev/null || fail "Install Node.js $(cat .node-version) first."
command -v pnpm > /dev/null || fail "Install pnpm first: npm install -g pnpm"

WANTED_NODE="$(cut -d. -f1 < .node-version)"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" != "$WANTED_NODE" ]; then
    echo "Warning: Node.js $(node -v) is installed, the repository is built with $(cat .node-version)." >&2
fi

# A universal build needs the prebuilt native modules (seshat) of both architectures.
# The workspace file is put back as it was once the script ends.
if [ "$ARCH" = "universal" ]; then
    cp pnpm-workspace.yaml pnpm-workspace.yaml.dis-beta-backup
    trap 'mv -f "$ROOT/pnpm-workspace.yaml.dis-beta-backup" "$ROOT/pnpm-workspace.yaml"' EXIT
    cat >> pnpm-workspace.yaml << EOF

supportedArchitectures:
    os: [current]
    cpu: [x64, arm64]
EOF
fi

echo "==> Installing dependencies"
pnpm install --frozen-lockfile

echo "==> Building Element Web"
# Element Web needs a config.json to build; a config of your own in apps/web is kept.
[ -f apps/web/config.json ] || cp "apps/desktop/$CONFIG_DIR/config.json" apps/web/config.json
(cd apps/web && CI_PACKAGE=true pnpm run build)

echo "==> Packing the web app with the beta config"
cd apps/desktop
rm -rf webapp webapp.asar dist
cp -R ../web/webapp webapp
cp -f "$CONFIG_DIR/config.json" webapp/config.json
pnpm run asar-webapp

echo "==> Building Element DIS Beta ($ARCH)"
export CSC_IDENTITY_AUTO_DISCOVERY=false
export VARIANT_PATH="$CONFIG_DIR/build.json"
if [ "$ARCH" = "universal" ]; then
    pnpm run build:universal --publish never -m dmg zip
else
    pnpm run build --publish never -m dmg zip "--$ARCH"
fi

echo
echo "Done:"
ls -1 dist/*.dmg dist/*-mac.zip
