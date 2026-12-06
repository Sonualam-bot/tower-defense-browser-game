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
- [ ] 5. Controls and complete game states
- [ ] 6. Visual polish and balance
- [ ] 7. Baseline performance instrumentation
- [ ] 8. Optimizations (grid, pooling, rendering, collision), each measured
- [ ] 9. Stress + 50-wave endurance tests
- [ ] 10. Delivery

## Notes / known limitations
- ~~M1: no render interpolation~~ → fixed in M2 (enemies store prevX/prevY; renderer lerps with alpha).
- ~~M2 demo spawner~~ → replaced by the wave system in M3.
- ~~Temporary click-to-damage~~ → removed in M4 (towers do the damage now).
- M4 BASELINE (for M8 comparison): `findTarget` and Cannon splash check every enemy (O(towers × enemies)); `findEnemyById` is a linear search per projectile per step; projectiles/effects removed with `filter`.
- M4: Placement mode ends after one tower (click the shop again to place another). Keyboard shortcuts come in M5.
- M4: A sold tower's in-flight projectiles still land (they carry their own damage).
- M3: Victory/defeat freeze the simulation and show a status line; proper overlays + restart are M5.
- M3: Wave numbers are a first guess; real balancing needs towers (M6).
- M2: `removeInactiveEnemies` uses `filter`, which allocates a new array every step. That's the deliberate baseline; pooling/compaction is an M8 candidate.
- M1: A devicePixelRatio change with no size change (dragging the window to another monitor) is not detected yet; ResizeObserver only reports size changes.
- M1: Static background is redrawn every frame. Caching it in an offscreen canvas is deferred until profiling (M7/M8) shows it matters.
