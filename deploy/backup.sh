#!/bin/sh
# Nightly backup of Duva's sync data on hserver1, run by root's crontab:
#   15 3 * * * /root/duva/backup.sh >> /root/duva-backups/backup.log 2>&1
# Keeps 30 days. Each backup is one .tar.gz holding a consistent copy of
# duva.sqlite (taken with SQLite's backup API, safe while the server runs) and images/.
set -eu
DATA=/root/duva/data
DEST=/root/duva-backups
KEEP_DAYS=30

stamp=$(date +%Y-%m-%d)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$DEST"

python3 - "$DATA/duva.sqlite" "$work/duva.sqlite" <<'EOF'
import sqlite3, sys
src = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
dst = sqlite3.connect(sys.argv[2])
src.backup(dst)
ok = dst.execute("PRAGMA integrity_check").fetchone()[0]
events = dst.execute("SELECT count(*) FROM events").fetchone()[0]
dst.close()
if ok != "ok":
    sys.exit(f"integrity check failed: {ok}")
print(f"{events} events")
EOF

cp -R "$DATA/images" "$work/images"
tar -czf "$DEST/duva-$stamp.tar.gz.tmp" -C "$work" duva.sqlite images
mv "$DEST/duva-$stamp.tar.gz.tmp" "$DEST/duva-$stamp.tar.gz"
find "$DEST" -name 'duva-*.tar.gz' -mtime +$KEEP_DAYS -delete
echo "$(date -Is) backed up to $DEST/duva-$stamp.tar.gz"
