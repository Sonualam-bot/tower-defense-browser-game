# Progress

Plan: `../tower-defense-complete-handoff/tower-defense-handoff/PROJECT_PLAN.md`

## Commands
- `npm run dev`: dev server at http://localhost:5173
- `npm test`: unit tests (vitest)
- `npm run smoke`: headless-Chrome browser checks (needs `npm run dev` running)
- `npm run build`: type-check + production build

## Milestones
- [x] **1. Project foundation**: Vite/React/TS, responsive shell, DPR-aware canvas, engine lifecycle, single fixed-timestep loop, static battlefield/path/base
- [ ] 2. Enemy movement and base
- [ ] 3. Economy and waves
- [ ] 4. Towers and combat
- [ ] 5. Controls and complete game states
- [ ] 6. Visual polish and balance
- [ ] 7. Baseline performance instrumentation
- [ ] 8. Optimizations (grid, pooling, rendering, collision), each measured
- [ ] 9. Stress + 50-wave endurance tests
- [ ] 10. Delivery

## Notes / known limitations
- M1: The loop does not interpolate rendering between simulation steps. On displays faster than 60 Hz some frames show no new simulation step. Revisit in M2 once things move.
- M1: A devicePixelRatio change with no size change (dragging the window to another monitor) is not detected yet; ResizeObserver only reports size changes.
- M1: Static background is redrawn every frame. Caching it in an offscreen canvas is deferred until profiling (M7/M8) shows it matters.
