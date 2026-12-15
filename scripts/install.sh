#!/bin/sh
# Copies the built plugin into a vault. Usage: sh scripts/install.sh [vault-path]
# Defaults to the bundled test-vault.
set -e
cd "$(dirname "$0")/.."
VAULT="${1:-test-vault}"
DEST="$VAULT/.obsidian/plugins/bloomnote-blocks"
if [ ! -f main.js ]; then
    echo "main.js not found — run 'npm run build' first" >&2
    exit 1
fi
mkdir -p "$DEST"
cp manifest.json main.js styles.css "$DEST/"
echo "Installed to $DEST"
