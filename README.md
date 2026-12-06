# Neon Bastion: Browser Tower Defense

**Play:** https://sonualam-bot.github.io/tower-defense-browser-game/
**Benchmark mode:** click **Benchmark** in the header (or open
https://sonualam-bot.github.io/tower-defense-browser-game/?bench)
**Performance results:** [NUMBERS.md](NUMBERS.md)

Defend the base from 50 waves of enemies. Place, upgrade and sell three tower
types against four enemy types. Runs entirely in the browser; no external
services.

## Run locally

```bash
npm install
npm run dev          # http://localhost:5173  (add ?bench for the benchmark panel)
npm test             # unit tests (vitest), includes balance and equivalence tests
npm run smoke        # browser smoke test (needs npm run dev running; uses Chrome)
npm run bench        # automated benchmark: 4 stress presets x 3 runs, JSON to benchmarks/
npm run profile      # per-system simulation cost (Node)
npm run balance      # bot players play full games and print per-wave reports
```

## Gameplay

| Tower | Cost | Role |
|---|---:|---|
| Pulse | 50 | Fast single-target homing shots |
| Cannon | 100 | Slow shells with splash damage |
| Tesla | 125 | Instant chain lightning (3 jumps, 0.8x damage per jump) |

| Enemy | Role |
|---|---|
| Scout | Basic |
| Grunt | Sturdy |
| Runner | Very fast, fragile |
| Tank | Very tough, slow, hits the base hard |

- 50 waves. Count, health (quadratic curve) and spawn density grow each wave.
  Themed waves: Rush (x5), Swarm (x7), Heavy (x0), and a Final assault.
- Upgrades (3 levels) improve damage, range and fire rate. Selling refunds 70%.
- Base health 20, credits from kills and wave bonuses, score, victory and
  game-over screens. Next-wave preview and enemy legend.
- Controls: Space pause, N start next wave, F cycle speed (1x/2x/3x),
  1/2/3 pick a tower, U upgrade, Esc or right-click cancel. Restart asks
  for confirmation mid-game.

## Architecture

**Stack:** Vite + React + TypeScript, Canvas 2D. No game engine library.

```
React (HUD, shop, panels)  <--- throttled snapshots (<=10/s) ---  GameEngine
        |  commands (place, upgrade, pause, speed...)                 |
        +---------------------------------------------------------->  |
                                                    one rAF loop: fixed-step update + render
                                                    GameState (plain data) + systems (plain functions)
```

- **The engine is plain TypeScript, not React.** All entities live in one
  `GameState` object. React never holds entities. It receives a small HUD
  snapshot at most every 100 ms, and only when something changed, so React
  re-renders don't scale with entity count.
- **Systems are plain functions** over `GameState` (`enemySystem`,
  `towerSystem`, `projectileSystem`, `waveSystem`, `economy`, `combat`).
  `stepSimulation()` is the single place that defines the update order. The
  engine, the tests and the balance bots all call it, so they run the same
  rules.
- **Waves are data:** `buildWave(n)` generates a list of `{type, delay}`
  spawns from a few formulas. Tuning happens in one place and is
  unit-testable.
- **Phase state machine:** `build -> wave -> build ... -> victory | defeat`.

### Game loop and timing (refresh-rate independence)
- **One** `requestAnimationFrame` loop for the whole game. There are no
  per-entity timers. Every timer (cooldowns, spawns, flashes) is a number
  advanced by the simulation step.
- **Fixed timestep with an accumulator:** the simulation always advances
  in 1/60 s steps. A 144 Hz display just runs fewer steps per frame and a
  30 Hz display more, so gameplay is identical on every display.
- **Speed control** (1x/2x/3x) runs more steps per frame, never bigger steps.
  Pause runs zero steps.
- **Spiral-of-death protection:** frame time is clamped to 100 ms and at most
  10 steps run per frame.
- **Render interpolation:** entities keep their previous position, and the
  renderer blends by `accumulator / step`, so motion is smooth on high
  refresh rate screens.

## Rendering approach
- A single Canvas 2D element. The 1280x720 world is letterboxed into any
  window size with one `setTransform`. The backing store is CSS size x device
  pixel ratio (capped at 2), so it is sharp on HiDPI without huge canvases.
- Simple vector shapes (no sprite assets). Each enemy type has its own
  silhouette and colour, and health bars are green/yellow/red.
- Visual feedback is cheap: hit flash, muzzle flash and base flash are
  just timers on entities. Death bursts are one effect object drawn at fixed
  angles, not particle objects.
- Pointer input is converted with the inverse of the render transform
  (`screenToWorld`).

## Performance

### How performance was measured
- **Benchmark mode** (`?bench`): a panel with seeded stress scenarios
  (configurable enemy/tower/projectile counts) that run through the **real
  game code**. A stress scenario only changes the starting state: enemies
  loop instead of leaking, and projectiles are topped up to the requested
  count.
- **Metrics per frame:** frame interval (average FPS, **P95 frame time**,
  **% of frames >33 ms**), update time and render time measured separately,
  and **sim speed** (game time advanced / real time, which detects slow
  motion that an FPS counter hides). Samples go into preallocated typed
  arrays, so measuring creates no garbage.
- **Protocol:** fixed seed, fresh scenario per run, warm-up, fixed measurement
  window, 3 repetitions, median. Results are exported as JSON with the
  environment (browser, OS, cores, viewport, DPR, build).
- `npm run bench` drives the same panel in Chrome automatically.
  `npm run profile` times each simulation system in Node, and
  `npm run raster-probe` measures canvas rasterization cost.

### Major bottlenecks found
1. **Projectile target lookup.** Every projectile found its target with a
   linear scan over all enemies, every step. At 5000 enemies / 1000
   projectiles this was **88% of simulation time**. Tower targeting, the
   obvious suspect, was only 4%, because towers only search when their
   cooldown is ready. Profiling before optimizing changed the plan.
2. **Canvas rasterization.** Drawing calls only queue commands, and the pixel
   work happens later, outside the timed render section. In headless Chrome
   this was ~32 ms per frame at 2500 enemies and ~60 ms at 5000. It is now
   the main limit.

### Optimizations used
| Optimization | What | Result (5000/100/1000) |
|---|---|---|
| Enemy id index | `Map<id, Enemy>` kept in sync at the only spawn and removal points. O(1) lookup instead of O(n). | Simulation step 7.85 -> 1.31 ms |
| Spatial grid | Uniform 64-unit bucket grid rebuilt once per step after enemies move, so it is never stale. Range queries visit nearby cells, then do an exact squared-distance check. Splash queries are widened by the largest enemy radius. | Targeting 0.29 -> 0.06 ms per step. Only pays off at high counts (rebuild costs O(n)). |
| Squared distances, no per-frame allocation in hot paths | Distance checks without `sqrt`. The grid reuses its arrays and the query scratch buffer. | |
| Throttled React HUD | Snapshots at most 10 per second, and only on change | React cost independent of entity count |

Combined in the browser: **9.4 -> 13.5 FPS**, update time **38 -> 4.6 ms per
frame**, and sim speed back to 100% (see [NUMBERS.md](NUMBERS.md)).

**Correctness of optimizations:** each is a runtime flag (`state.opt`), so
the naive baseline stays available and can be toggled live in `?bench`.
`equivalence.test.ts` requires **bit-identical** results with optimizations
off and on: a 20 s stress run per flag combination and a full 50-wave bot
game. Tie-breaks are explicit (lower id wins), so the grid's different
iteration order cannot change which enemy is picked. Combat tests run in both
modes, and each test was checked by injecting a bug (no splash widening,
off-by-one query range) and confirming it fails.

### Not done / limitations (honest)
- The 45 FPS target at 5000/100/1000 is not met in headless software
  rendering. The next step is reducing pixel work: batch same-colour shapes
  into one path, cache the static background and path on an offscreen
  canvas, and simplify per-enemy details at high counts.
- Object pooling was not implemented. A 50-wave memory trend test was not
  run. Heap readings in the panel are Chromium-only and coarse.
- Off-screen culling: the whole map is always visible, so only enemies at
  the off-screen spawn are outside the view.

## Design decisions
- **Canvas 2D over DOM/SVG:** thousands of moving entities would mean
  thousands of DOM nodes. Canvas draws everything in one element. WebGL would
  be faster for very high counts but adds a lot of complexity.
- **Start naive, measure, then optimize:** the baseline was kept on purpose
  and stays available behind flags, so every gain is measured against it.
- **Balance by bot players:** the simulation is deterministic, so scripted
  bots (strong, weak, single-tower-type) play complete games, and balance is
  enforced by tests: the strong bot wins with damage, the weak bot loses
  between waves 20 and 45, and no single tower type can win alone.
- **Projectiles reference targets by id, not by object:** a removed enemy can
  never be damaged by accident. A Pulse shot fizzles if its target dies,
  while a Cannon shell still explodes at the last known position.
- **Cooldowns use `=`, spawns use `+=`:** towers can't "bank" shots while
  idle, but spawn spacing stays exact.
- **Tests at three levels:** unit tests for systems, determinism and
  equivalence tests for the simulation, and a browser smoke test (one rAF
  loop under StrictMode, canvas sizing, layout stability, controls, game
  states, benchmark mode).
- **Deployment:** GitHub Pages via GitHub Actions (tests run before every
  deploy).

Development log per milestone: [PROGRESS.md](PROGRESS.md). Benchmark details:
[benchmarks/README.md](benchmarks/README.md).
