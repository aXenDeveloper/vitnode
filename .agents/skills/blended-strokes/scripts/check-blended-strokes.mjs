#!/usr/bin/env node

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const cssFiles = new Set(['.css', '.scss', '.pcss']);
const markupFiles = new Set(['.html', '.jsx', '.tsx', '.vue', '.svelte', '.astro']);
const skipDirectories = new Set(['.git', 'node_modules', 'dist', 'build', '.next', 'coverage']);

const declaration = /(?:^|[;{\n])\s*(border(?:-(?:top|right|bottom|left|block(?:-start|-end)?|inline(?:-start|-end)?))?(?:-(?:width|style|color))?|box-shadow|outline-offset)\s*:\s*([^;}]+)/gi;
const reset = /^(?:0(?:px)?|none|transparent|unset|initial)(?:\s*!important)?$/i;
const shadowRing = /(?:^|,)\s*(inset\s+)?0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+([\d.]+)px\s+(.+)/i;
const opaqueHex = /^#(?:[\da-f]{6}|[\da-f]{3})(?=\s|,|$)/i;
const staticClasses = /\bclass(?:Name)?\s*=\s*(["'])(.*?)\1/gs;
const borderUtility = /^border(?:-(?!(?:collapse|separate|none|transparent|spacing)(?:-|$))[^\s]+)?$/;

function cssReason(property, value) {
  if (property.startsWith('border')) {
    if (!reset.test(value)) return 'Review an inside border on a decorative surface';
  } else if (property === 'outline-offset') {
    if (/^-\d|^-\./.test(value)) return 'Review an outline pulled inside its box';
  } else {
    const ring = value.match(shadowRing);
    if (!ring || Number(ring[2]) === 0) return;
    if (ring[1]) return 'Review an inset spread ring';
    if (opaqueHex.test(ring[3])) return 'Review an opaque spread ring';
    if (Number(ring[2]) > 0.5) return 'Review a ring wider than 0.5px outside the 1× fallback';
  }
}

function inspect(source, extension) {
  const hits = [];
  const add = (index, note, sample) => {
    const line = source.slice(0, index).split('\n').length;
    hits.push({ line, note, sample });
  };

  if (cssFiles.has(extension)) {
    const clean = source.replace(/\/\*[\s\S]*?\*\//g, text => text.replace(/[^\n]/g, ' '));
    for (const match of clean.matchAll(declaration)) {
      const [, name, raw] = match;
      const value = raw.trim();
      const note = cssReason(name.toLowerCase(), value);
      if (note) add(match.index + match[0].indexOf(name), note, name + ': ' + value);
    }
  }

  if (markupFiles.has(extension)) {
    for (const match of source.matchAll(staticClasses)) {
      for (const token of match[2].matchAll(/\S+/g)) {
        const utility = token[0].split(':').at(-1).replace(/^!|!$/g, '');
        if (borderUtility.test(utility) && utility !== 'border-0') {
          add(match.index + match[0].indexOf(match[1]) + 1 + token.index, 'Review a Tailwind inside border utility', token[0]);
        }
      }
    }
  }
  return hits;
}

function* sourceFiles(path) {
  if (statSync(path).isFile()) {
    const extension = extname(path);
    if (cssFiles.has(extension) || markupFiles.has(extension)) yield path;
    return;
  }

  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || (entry.isDirectory() && skipDirectories.has(entry.name))) continue;
    yield* sourceFiles(join(path, entry.name));
  }
}

if (process.argv[2] === '--self-test') {
  assert.equal(inspect('.card { border: 1px solid #e5e5e5; border-radius: 14px; }', '.css').length, 1);
  assert.equal(inspect('.card { border: 0; box-shadow: 0 0 0 var(--stroke-width) var(--stroke-color); }', '.css').length, 0);
  assert.equal(inspect('.card { box-shadow: inset 0 0 0 .5px #aaa; }', '.css').length, 1);
  assert.equal(inspect('.card { box-shadow: 0 0 0 0.5px #aaa; }', '.css').length, 1);
  assert.equal(inspect('.card:focus-visible { outline: 2px solid; outline-offset: 3px; }', '.css').length, 0);
  assert.equal(inspect('.card {\n  outline-offset: -1px;\n}', '.css')[0].line, 2);
  assert.equal(inspect('<div className="border-0 rounded-2xl dark:border-zinc-700">', '.tsx').length, 1);
  assert.equal(inspect('/* .fake { border: 1px solid red; } */', '.css').length, 0);
  console.log('8 blended-strokes fixtures passed.');
} else {
  const roots = process.argv.slice(2);
  if (roots.length === 0) {
    console.error('Usage: node check-blended-strokes.mjs <file-or-directory> […]');
    process.exit(2);
  }

  let count = 0;
  for (const path of new Set(roots.flatMap(root => [...sourceFiles(root)]))) {
    for (const { line, note, sample } of inspect(readFileSync(path, 'utf8'), extname(path))) {
      console.log(path + ':' + line + ' ' + note + ' — ' + sample);
      count++;
    }
  }
  console.log(count + ' review candidate' + (count === 1 ? '' : 's') + '.');
  process.exitCode = count > 0 ? 1 : 0;
}
