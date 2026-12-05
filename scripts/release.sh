#!/bin/sh
# Bumps the version everywhere, commits it and tags it. Never pushes.
# Usage: scripts/release.sh 0.4.0
set -e
cd "$(dirname "$0")/.."

version="$1"
echo "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || { echo "Usage: $0 MAJOR.MINOR.PATCH" >&2; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Commit or stash your changes first." >&2; exit 1; }
git rev-parse "v$version" >/dev/null 2>&1 && { echo "Tag v$version exists." >&2; exit 1; }

sed -i '' -E "s/^(	\"version\": )\"[^\"]*\"/\1\"$version\"/" package.json src-tauri/tauri.conf.json
sed -i '' -E "1,/^version = /s/^version = \"[^\"]*\"/version = \"$version\"/" src-tauri/Cargo.toml
(cd src-tauri && cargo update --package skola --offline >/dev/null)

git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "Release $version"
git tag "v$version"
echo "Tagged v$version. Publish it with: git push origin main v$version"
