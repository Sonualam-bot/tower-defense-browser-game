# Benchmarks

Raw results are the JSON files in this folder (exported by the benchmark
panel, one object per run, with the environment embedded). Nothing here is
estimated: every number comes from one of those files.

How to reproduce:

```bash
npm run bench                       # all 4 presets, 5 s warm-up, 30 s x 3 runs, headless
npm run bench -- --headed           # same in a visible Chrome window (preferred for reporting)
npm run raster-probe                # diagnostic: canvas rasterization cost per frame
```

Or open the game with `?bench` in the URL and use the Performance panel.

## Baseline (Milestone 7, naive algorithms)

File: `baseline-2026-12-06T10-08-28-644Z.json`

**Environment:** Chrome 149 **headless** (software rendering), Linux, 4 logical
cores, viewport 1400x900, DPR 1, production build, seed 12345, 5 s warm-up,
30 s measured, 3 runs, median run shown (by FPS).
CPU model and RAM are not exposed to the browser: fill them in by hand.

| Enemies | Towers | Projectiles* | Avg FPS | P95 frame (ms) | Frames >33 ms | Update avg (ms) | Render avg (ms) | Sim speed | FPS of the 3 runs |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 500 | 20 | 102 | 58.6 | 16.8 | 2.1% | 0.21 | 1.36 | 100% | 58.3, 58.6, 59.4 |
| 1000 | 40 | 263 | 59.6 | 16.8 | 0.6% | 0.48 | 2.11 | 100% | 56.2, 59.7, 59.6 |
| 2500 | 75 | 518 | 24.8 | 50.1 | 100% | 4.67 | 3.91 | 100% | 24.8, 24.8, 24.5 |
| 5000 | 100 | 1000 | 9.4 | 116.7 | 100% | 37.49 | 7.44 | 94% | 9.3, 9.4, 9.5 |

\* measured at the end of the run: the scenario keeps *at least* the requested
count, and towers' real shots come on top.

### Where the frame time goes

Frame time = update + render + **other** (time outside both timed sections).
The raster probe shows "other" is mostly canvas **rasterization** (drawing
commands are queued during `render()` and turned into pixels later):

| Scenario | Frame avg | Update | Render (issuing commands) | Other | Forced raster (probe) |
|---|---:|---:|---:|---:|---:|
| 2500/75/500 | 40.4 | 4.7 | 3.9 | ~32 | 31.6 |
| 5000/100/1000 | 106 | 37.5 | 7.5 | ~62 | 60.0 |

Reading:
- Up to 1000 enemies the game holds 60 FPS (the remaining time is idle,
  waiting for the next display frame).
- At 2500 the **pixel work** of rendering dominates (~32 of 40 ms).
- At 5000 the **simulation** also becomes expensive (37.5 ms/frame) and the
  game can no longer keep real time: sim speed 94% means the loop's step cap
  dropped ~6% of game time (slow motion).
- Compare update cost **per simulation step**, not per frame: slow frames run
  more steps each (steps/frame = sim speed x 60 / FPS: ~2.4 at 2500, ~6.0 at
  5000). Per step: 4.67/2.42 = ~1.9 ms -> 37.49/6.0 = ~6.2 ms, i.e. ~3.2x for
  2x the enemies. That fits quadratic work: towers x enemies grows 2.7x
  (187,500 -> 500,000 pairs) and projectiles x enemies ~3.9x. These are the
  naive targeting / id lookup / splash loops that Milestone 8 targets.

### Caveats
- **Headless Chrome rasterizes in software.** A normal Chrome window with GPU
  acceleration will likely spend far less time rasterizing, so the FPS
  numbers above are specific to this environment. Use a headed run on the
  target machine for reported numbers; compare before/after only within the
  same environment.
- The JS heap readings (`performance.memory`) are coarse and Chromium-only:
  supporting evidence, not a memory analysis.
