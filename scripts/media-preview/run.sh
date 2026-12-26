#!/usr/bin/env bash
# Run from a checkout with Node 24, npm and Bun. The fixture uses no live API.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
out="${1:-$root/media-preview}"
mkdir -p "$out"
export SCREENSHOT_DIR="$(cd "$out" && pwd)"
cd "$root"
if [[ ! -d packages/vitnode/node_modules/react ]]; then
  bun install --frozen-lockfile --ignore-scripts
fi
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
npm install --prefix "$temp/runtime" --ignore-scripts --no-audit --no-fund playwright@1.56.1
export NODE_PATH="$temp/runtime/node_modules"
"$temp/runtime/node_modules/.bin/playwright" install --with-deps chromium
cp scripts/media-preview/{entry.tsx,build.ts,style.mjs,fetcher.ts,snap.cjs} "$temp/"
cd "$temp"
ln -s "$root/packages/vitnode/src" src
ln -s "$root/packages/api/src" api
ln -s "$root/packages/vitnode/node_modules" node_modules
ln -s "$root/apps/web/src/site/solutions/story/films" films
ln -s "$root/apps/web/src/site/solutions/stories/reels" reels
ln -s "$root/apps/web/public/brand/vitnode-cover-youtube-2560x1440.png" brand.png
ln -s "$root/apps/web/node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2" font.woff2
echo '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><div id="root"></div><script src="/entry.js"></script>' > index.html
bun build.ts
node style.mjs
node snap.cjs before
node snap.cjs
ls -lh "$SCREENSHOT_DIR"