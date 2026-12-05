#!/bin/sh
# Builds the Mac (Tauri) version of Skola and reinstalls it to /Applications.
set -e
cd "$(dirname "$0")/.."
# Local builds are not signed for updates; only releases are.
pnpm tauri build --bundles app --config '{"bundle":{"createUpdaterArtifacts":false}}'
osascript -e 'quit app "Skola"' 2>/dev/null || true
sleep 1
pkill -x Skola 2>/dev/null || true
rm -rf /Applications/Skola.app
cp -R src-tauri/target/release/bundle/macos/Skola.app /Applications/
open /Applications/Skola.app
echo "Skola reinstalled."
