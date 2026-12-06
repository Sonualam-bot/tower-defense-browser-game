# Performance Numbers

Every number below was measured. None are estimates. The raw per-run data
(JSON, with the environment embedded) is in [`benchmarks/`](benchmarks/).

## Environment (automated runs)
- Date: 2026-12-06
- Browser: Chrome 149, **headless** (software rasterization, no GPU)
- OS: Linux, 4 logical CPU cores (CPU model and RAM are not exposed to the browser)
- Viewport 1400x900, device pixel ratio 1, production build
- Seed 12345 (identical starting state for every run)
- Protocol: fresh scenario per run, warm-up, fixed measurement window,
  3 repetitions, **median run** reported (by average FPS)
  - Baseline: 5 s warm-up, 30 s measured
  - Optimized: 3 s warm-up, 15 s measured (deadline). Run-to-run spread
    was under 1 FPS in every scenario.

Headless Chrome rasterizes the canvas in software, which is far slower than
a normal GPU-accelerated Chrome window. Before/after comparisons are only
made within this same environment.

## Breaking point of the initial (naive) implementation

| Enemies | Towers | Projectiles | Avg FPS | P95 frame (ms) | Frames >33 ms | Sim speed |
|---:|---:|---:|---:|---:|---:|---:|
| 500 | 20 | 100 | 58.6 | 16.8 | 2.1% | 100% |
| 1000 | 40 | 250 | 59.6 | 16.8 | 0.6% | 100% |
| 2500 | 75 | 500 | 24.8 | 50.1 | 100% | 100% |
| 5000 | 100 | 1000 | 9.4 | 116.7 | 100% | 94% |

The naive version holds 60 FPS up to about 1000 enemies and breaks between
1000 and 2500. At 5000 the simulation falls behind real time: a sim speed of
94% means the game runs in slow motion.

## Summary

| Scenario | Enemies | Towers | Projectiles | Avg FPS | P95 frame time (ms) | Frames >33ms (%) | Notes |
|---|---:|---:|---:|---:|---:|---:|---|
| Baseline | 5000 | 100 | 1000 | 9.4 | 116.7 | 100 | update 38.0 ms/frame, sim 94% |
| Optimized (index + grid) | 5000 | 100 | 1000 | 13.5 | 83.4 | 100 | update 4.6 ms/frame, sim 100% |

The 45 FPS target at 5000/100/1000 is **not** met in this environment. After
the simulation fixes, the remaining cost is canvas rasterization: about
60 ms per frame in headless software rendering. See "Where the time goes"
below.

## Optimization 1: Enemy id index (Map lookup)

Every projectile looked up its target with a linear scan over all enemies,
every step: 1000 projectiles x 5000 enemies.

Node profile, `npm run profile`, simulation only, ms per 1/60 s step:

| 5000/100/1000 | Before (none) | After (index) |
|---|---:|---:|
| Total step | 7.85 | 1.31 |
| moveProjectiles | 6.94 (88%) | 0.40 |

## Optimization 2: Spatial grid (targeting, splash, chain lightning)

| 5000/100/1000, ms per step | Index only | Index + grid |
|---|---:|---:|
| Total step | 1.31 | 1.12 |
| updateTowers (targeting) | 0.29 | 0.06 |
| Grid rebuild | 0 | 0.19 |

This is a mixed result. At 500 and 1000 enemies the grid alone is slower than
no grid (0.120 -> 0.138 and 0.350 -> 0.383 ms per step), because rebuilding
it every step costs O(enemies) and towers only query when their cooldown is
ready. It pays off only at high entity counts.

## Combined: browser before/after (same build, toggles off vs on)

| Metric | 2500/75/500 before | after | 5000/100/1000 before | after |
|---|---:|---:|---:|---:|
| Avg FPS | 25.3 | 26.1 | 9.4 | **13.5** |
| P95 frame time (ms) | 50.1 | 50.0 | 116.7 | **83.4** |
| Frames >33 ms (%) | 100 | 100 | 100 | 100 |
| Update time (ms/frame) | 3.92 | 1.22 | 38.00 | **4.60** |
| Sim speed | 100% | 100% | 94% | **100%** |

## Where the time goes (why FPS is still limited)

Frame time = update + render (issuing canvas commands) + other. "Other" is
measured by `npm run raster-probe`, which forces the canvas to rasterize
immediately and times it:

| Scenario | Frame avg (ms) | Update | Render | Other | Forced raster |
|---|---:|---:|---:|---:|---:|
| 2500/75/500 (baseline) | 40.4 | 4.7 | 3.9 | ~32 | 31.6 |
| 5000/100/1000 (baseline) | 106 | 37.5 | 7.5 | ~62 | 60.0 |

Next optimization (not done): reduce pixel work by batching same-colour shapes
into one path, caching the static background and path, and simplifying
per-enemy details such as health bars when thousands are on screen.

## Visible Chrome window (GPU path, same machine)

Files: `benchmarks/gpu-none-2026-12-06T11-00-40-391Z.json` and
`benchmarks/gpu-all-2026-12-06T11-02-37-241Z.json`. Chrome 149, headed window,
Linux, 4 cores, 1400x900 @1, production build. 2 s warm-up, 10 s measured,
3 runs, median (shortened protocol because of the deadline).

| Scenario | Optimizations | Avg FPS | P95 (ms) | Frames >33 ms | Update (ms/frame) | Render (ms) | Sim speed |
|---|---|---:|---:|---:|---:|---:|---:|
| 1000/40/250 | none | 23.5 | 50.0 | 97.0% | 1.14 | 2.56 | 100% |
| 1000/40/250 | index + grid | 23.6 | 50.0 | 96.6% | 0.63 | 2.58 | 100% |
| 2500/75/500 | none | 10.1 | 116.6 | 99.0% | 8.99 | 4.57 | 95% |
| 2500/75/500 | index + grid | 10.1 | 116.6 | 99.0% | 3.62 | 4.98 | 97% |
| 5000/100/1000 | none | 5.4 | 216.4 | 100% | 32.07 | 8.06 | 53% |
| 5000/100/1000 | index + grid | 5.3 | 349.6 | 96.3% | **6.05** | 9.07 | 50% |

On this machine the visible window is **rasterization-bound**: even 1000
enemies run at about 23 FPS, so the simulation optimizations do not change
FPS here. They still cut update time 5x at 5000 enemies (32 -> 6 ms per
frame). At 5000 the frame takes longer than the loop's 100 ms clamp anyway,
so sim speed stays near 50% in both modes. Raising FPS on this machine needs
the rendering work described above.

(The headless numbers earlier in this file come from a different raster path
and are only compared with each other.)
