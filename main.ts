// Lanternfall Tactics — entrypoint (Node 22, standard library only).
//
// The game is the static site under game/ (index.html + ES modules, no build
// step, no network, no dependencies). This program hands it in: it copies
// game/ and screenshots/ from beside this file into the output directory and
// writes dossier.json there with the vendored make.fun library, unchanged.
//
// Paths are resolved relative to this file (import.meta.url), never the
// working directory, so the grader can run `node /bot/main.ts` from anywhere.
// Output is a pure function of the repository contents: no timestamps, no
// randomness, no environment reads beyond MAKEFUN_OUTPUT_DIR (which stands in
// for /output outside the grader, e.g. `MAKEFUN_OUTPUT_DIR=out node main.ts`).
// Serve the game locally with any static server, e.g. `node serve.ts`.

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

// Caps the scorer enforces: at most 4 screenshots of 256 KiB each, a bounded
// game/ tree, and a dossier text budget. Passing them here means a local run
// refuses exactly what the grader would refuse, before anything is submitted.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Fail loudly and early if the hand-in is incomplete, rather than letting
// the dossier builder be the first thing to notice a missing cover shot.
if (!existsSync(join(here, "game", "index.html"))) {
  console.error("main.ts: game/index.html is missing — nothing to hand in");
  process.exit(1);
}

try {
  writeFileSync(join(out, "dossier.json"), buildDossier(out, caps));
  console.log("Lanternfall Tactics: game/, screenshots/ and dossier.json written to " + out);
} catch (err) {
  if (err instanceof DossierError) {
    console.error("main.ts: dossier refused: " + err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
