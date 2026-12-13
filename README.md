# lanternfall-tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/ardivan780/lanternfall-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/ardivan780/lanternfall-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Lanternfall Tactics** — a deterministic turn-based tactics game about four
lantern-keepers holding island lights against a storm of beasts. Every enemy
**telegraphs its exact attack** (orange tile + damage number, and it never
lies), every attack always lands, and the strongest weapon on the board is
displacement: shove and pull beasts into the sea, slam them into oil barrels,
pin their wings, chain lightning through the pack.

- **7-mission campaign** with rotating objectives — guard the lanterns,
  survive the squall, run the beacon, break the armoured Bulwark — plus
  star ratings and a 1-of-3 blessing draft between islands.
- **4 keeper classes** (Warden, Archer, Tidecaller, Sparkwright) with distinct
  silhouettes, ranges, cooldown abilities and passives; **4 beast behaviours**
  (Brute, Spitter, lantern-hunting Skitter, unpushable Bulwark).
- **Terrain that matters**: pinewood defence, stone cover, high ground,
  sea drowning, cliffs, exploding barrels, telegraphed spawns.
- **Perfect-information UX**: exact damage forecasts, free move undo, one
  whole-turn rewind per mission, battle log, coach-mark tutorial.
- **Seeded skirmish** mode, synthesised WebAudio sound (no samples), canvas
  particles, screen shake, damage numbers — zero dependencies, zero network,
  everything drawn in code. Progress saves in `localStorage`.
- Keyboard, mouse and touch; responsive layout.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
# or hand the entry in exactly as the grader does:
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22) copies `game/` and `screenshots/` to the output directory
and writes `dossier.json` with the vendored make.fun library in `vendor/`.
The game itself is plain static files under `game/` — any static HTTP server
can host it, fully offline.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
