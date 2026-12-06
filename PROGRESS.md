# Progress

Plan: `../tower-defense-complete-handoff/tower-defense-handoff/PROJECT_PLAN.md`

## Commands
- `npm run dev`: dev server at http://localhost:5173
- `npm test`: unit tests (vitest)
- `npm run smoke`: headless-Chrome browser checks (needs `npm run dev` running)
- `npm run build`: type-check + production build

## Milestones
- [x] **1. Project foundation**: Vite/React/TS, responsive shell, DPR-aware canvas, engine lifecycle, single fixed-timestep loop, static battlefield/path/base
- [x] **2. Enemy movement and base**: 4 enemy types, waypoint movement with corner carry-over, render interpolation, leaking/base health, health/death, throttled HUD snapshots
- [x] **3. Economy and waves**: phase state machine (build/wave/victory/defeat), 50 data-driven waves with themes, countdown + start-early, credits/score from kills and wave bonuses
- [x] **4. Towers and combat**: shop + placement mode with grid validation and ghost preview, Pulse/Cannon/Tesla behaviours, homing projectiles by target id, splash, chain lightning, select/upgrade/sell, feedback notices
- [x] **5. Controls and complete game states**: pause (= time scale 0), 1x/2x/3x speed via more fixed steps, restart by replacing the state object, game-over/victory overlay with Play again, keyboard shortcuts, confirm-before-restart, disabled states
- [x] **6. Visual polish and balance**: balance tuned with deterministic bot players (regression-tested; `npm run balance`), hit/muzzle/base flashes, death bursts, base health ring, hover range, next-wave preview + enemy legend, medium breakpoint, layout-stability checks
- [x] **7. Baseline performance instrumentation**: `?bench` panel (live FPS/P95/>33 ms, update vs render split, entity counts, heap, environment), seeded stress scenarios running through the real `stepSimulation`, warm-up + repetitions + median, JSON export, `npm run bench`, raster probe; baseline recorded in `benchmarks/README.md`
- [~] **8. Optimizations**: done: enemy id index + spatial grid (runtime toggles, equivalence-tested, measured: 5000 enemies 9.4 -> 13.5 FPS, update 38 -> 4.6 ms/frame). Not done: pooling, rendering
- [ ] 9. Stress + 50-wave endurance tests
- [ ] 10. Delivery

## Notes / known limitations
- ~~M1: no render interpolation~~ → fixed in M2 (enemies store prevX/prevY; renderer lerps with alpha).
- ~~M2 demo spawner~~ → replaced by the wave system in M3.
- ~~Temporary click-to-damage~~ → removed in M4 (towers do the damage now).
- M4 BASELINE (for M8 comparison): `findTarget` and Cannon splash check every enemy (O(towers × enemies)); `findEnemyById` is a linear search per projectile per step; projectiles/effects removed with `filter`.
- M4: Placement mode ends after one tower (click the shop again, or press 1/2/3, to place another).
- M4: A sold tower's in-flight projectiles still land (they carry their own damage).
- M3: Victory/defeat freeze the simulation and show a status line; proper overlays + restart are M5.
- ~~M3 wave numbers were a first guess~~ → tuned in M6 with bots (quadratic health curve, halved kill rewards, Cannon nerf, softer Rush/Swarm spikes).
- M2: `removeInactiveEnemies` uses `filter`, which allocates a new array every step. That's the deliberate baseline; pooling/compaction is an M8 candidate.
- M1: A devicePixelRatio change with no size change (dragging the window to another monitor) is not detected yet; ResizeObserver only reports size changes.
- M1: Static background is redrawn every frame. Caching it in an offscreen canvas is deferred until profiling (M7/M8) shows it matters.
- M5: Building, upgrading and selling are allowed while paused (deliberate design choice).
- M5: At 3x speed a frame needs 3 sim steps; MAX_STEPS_PER_FRAME (10) still bounds a stalled frame. If 3x ever causes slow frames, that shows up in the M7 metrics.
- M5: The victory overlay is the same component as defeat (phase-driven). Victory itself is unit-tested (full 50-wave run) but not reached in the browser smoke test (too long even at 3x).
- M6 balance caveats: bots approximate human play. The strong bot's damage all comes on wave 50, so mid-game may feel comfortable to a skilled human. The cannon-heavy mix wins flawlessly (skill ceiling). Late-game tower counts reach ~190, which matters for M7+ performance (towers x enemies targeting).
- M6: The simulation step order now lives in one place: `game/simulation.ts` (`stepSimulation`), shared by engine, tests and bots.
- M7 baseline (headless Chrome, software raster): 60 FPS up to 1000 enemies; 24.8 FPS at 2500 (rasterization dominates); 9.4 FPS at 5000 (update 37.5 ms/frame + rasterization ~60 ms; sim falls to 94% real time). Headless numbers are environment-specific: re-run headed for reporting.
- M7: `renderMs` only times issuing canvas commands; rasterization happens later and shows up as "other" frame time (confirmed with `scripts/raster-probe.mjs`).
- M8: profiled first; the hotspot was projectile id lookup (88%), not targeting. Grid only pays off at high counts. Rendering (rasterization) is now the bottleneck.
