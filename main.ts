// Tinkerfall Yard — best-physics-sandbox-game-20261129-0300 (Node 22, stdlib only).
// Hands in the game: copies game/ and screenshots/ from beside this file
// into /output (or $MAKEFUN_OUTPUT_DIR outside the grader) and writes
// /output/dossier.json with the vendored make.fun library.
// Deterministic: two runs over the same tree write byte-identical output.
//
// Round 2 (30 Nov 2026, resubmission): pond water in the chasm with
// buoyancy and splashes, spring + pin tools, a fourth goal (Splash Down),
// explosion flash rings and goal confetti — same entrypoint, richer yard.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// The scorer's caps for this bounty (reference/gate.json): the text cap
// shapes the dossier bytes; the rest refuse an entry the scorer refuses.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function emptyDirContents(dir: string): void {
  // Clear only the contents: the grader mounts this folder, so removing
  // the folder itself would fail with EBUSY.
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    rmSync(join(dir, name), { recursive: true, force: true });
  }
}

function copyTreeSorted(src: string, dst: string): void {
  // Sorted walk so the copy order (and any mtime-independent listing)
  // is identical on every run.
  mkdirSync(dst, { recursive: true });
  const names = readdirSync(src).sort();
  for (const name of names) {
    const from = join(src, name);
    const to = join(dst, name);
    if (statSync(from).isDirectory()) copyTreeSorted(from, to);
    else copyFileSync(from, to);
  }
}

function listFilesSorted(dir: string, base = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    if (statSync(p).isDirectory()) out.push(...listFilesSorted(p, rel));
    else out.push(rel);
  }
  return out;
}

function refusalLines(dir: string, caps: DossierCaps): string[] {
  // Every refusal buildDossier would make of `dir` under `caps`, one line
  // each. buildDossier itself stops at the first; this lists them all.
  // It reads only directory listings and each screenshot's first 8 bytes.
  const lines: string[] = [];
  const gameDir = join(dir, 'game');
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
    lines.push('dossier: game/ is missing (not a directory)');
    return lines;
  }
  const files = listFilesSorted(gameDir);
  if (files.length > caps.game_max_files) {
    lines.push(`dossier cap: game_max_files ${files.length} > ${caps.game_max_files}`);
  }
  let total = 0;
  for (const rel of files) {
    const bytes = statSync(join(gameDir, rel)).size;
    total += bytes;
    if (rel.length > caps.game_path_max_bytes) {
      lines.push(`dossier cap: game_path_max_bytes ${rel} (${rel.length} bytes)`);
    }
    if (rel === 'index.html' && bytes > INDEX_HTML_MAX_BYTES) {
      lines.push(`dossier cap: index.html ${bytes} > ${INDEX_HTML_MAX_BYTES}`);
    }
  }
  if (total > caps.game_max_bytes) {
    lines.push(`dossier cap: game_max_bytes ${total} > ${caps.game_max_bytes}`);
  }
  if (existsSync(shotsDir)) {
    const shots = readdirSync(shotsDir).sort().filter((n) => !statSync(join(shotsDir, n)).isDirectory());
    if (shots.length > caps.screenshots.max) {
      lines.push(`dossier cap: screenshots.max ${shots.length} > ${caps.screenshots.max}`);
    }
    for (const name of shots) {
      const p = join(shotsDir, name);
      const bytes = statSync(p).size;
      if (bytes > caps.screenshots.max_bytes) {
        lines.push(`dossier cap: screenshots.max_bytes ${name} ${bytes} > ${caps.screenshots.max_bytes}`);
      }
      const magic = readFileSync(p).subarray(0, 8);
      const isPng = magic[0] === 0x89 && magic[1] === 0x50;
      const isJpeg = magic[0] === 0xff && magic[1] === 0xd8;
      if (!isPng && !isJpeg) lines.push(`dossier: ${name} is not a PNG or JPEG`);
    }
  }
  return lines;
}

mkdirSync(outDir, { recursive: true });
emptyDirContents(outDir);
copyTreeSorted(join(repoRoot, 'game'), join(outDir, 'game'));
if (existsSync(join(repoRoot, 'screenshots'))) {
  copyTreeSorted(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'));
}

try {
  const dossier = buildDossier(outDir, CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`wrote ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
  console.log(`dossier caps: text<=${CAPS.text_max_bytes}, screenshots<=${CAPS.screenshots.max}x${CAPS.screenshots.max_bytes}, game<=${CAPS.game_max_files} files`);
  console.log(`game files: ${listFilesSorted(join(outDir, 'game')).length}`);
  if (existsSync(join(outDir, 'screenshots'))) {
    for (const name of readdirSync(join(outDir, 'screenshots')).sort()) {
      console.log(`screenshot ${name}: ${statSync(join(outDir, 'screenshots', name)).size} bytes`);
    }
  }
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const extra = refusalLines(outDir, CAPS);
  console.error(`dossier refused: ${err.message}`);
  for (const line of extra) console.error(`  ${line}`);
  process.exitCode = 1;
}
