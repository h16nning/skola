#!/bin/sh
# Builds the Node version of Duva and redeploys it to hserver1 (/root/duva).
set -e
cd "$(dirname "$0")/.."
env -u TAURI_ENV_PLATFORM pnpm build
rsync -az --delete build/ root@notes.hflath.de:/root/duva/build/
rsync -az package.json deploy/Dockerfile deploy/compose.yaml deploy/backup.sh root@notes.hflath.de:/root/duva/
ssh root@notes.hflath.de 'cd /root/duva && docker compose up -d --build'
