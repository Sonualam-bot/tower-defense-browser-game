import { useState } from 'react';
import type { GameEngine, PerfSnapshot } from '../game/engine';
import { medianRun, optimizationName, toMarkdownRow, type BenchmarkResult } from '../game/performance/benchmark';
import type { OptimizationFlags } from '../game/types';

const OPTIMIZATION_LABELS: Array<[keyof OptimizationFlags, string, string]> = [
  ['enemyIndex', 'Enemy id index', 'Map lookup instead of scanning all enemies'],
  ['spatialGrid', 'Spatial grid', 'Range queries visit nearby cells only'],
];
import { STRESS_PRESETS } from '../game/performance/stressTest';

interface PerformancePanelProps {
  perf: PerfSnapshot | null;
  engine: () => GameEngine | null;
}

/** Downloads results as a JSON file (no server involved). */
function downloadJson(results: BenchmarkResult[]) {
  const blob = new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `benchmark-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

const num = (v: number, digits = 1) => v.toFixed(digits);

/**
 * Benchmark panel (shown with ?bench in the URL). Pick a scenario, run it
 * with warm-up and repetitions, read live numbers, export the results.
 */
export function PerformancePanel({ perf, engine }: PerformancePanelProps) {
  const [settings, setSettings] = useState({ ...STRESS_PRESETS[0] });
  const [warmup, setWarmup] = useState(5);
  const [duration, setDuration] = useState(30);
  const [repetitions, setRepetitions] = useState(3);
  const [label, setLabel] = useState('baseline');
  const [copied, setCopied] = useState(false);

  if (!perf) return null;
  const running = perf.status.phase === 'warmup' || perf.status.phase === 'recording';
  const median = medianRun(perf.results.filter((r) => r.label === label));

  const field = (key: 'enemies' | 'towers' | 'projectiles' | 'seed', text: string) => (
    <label className="perf-field">
      <span>{text}</span>
      <input
        type="number"
        min={0}
        value={settings[key]}
        disabled={running}
        onChange={(e) => setSettings({ ...settings, [key]: Math.max(0, Number(e.target.value) || 0) })}
        data-testid={`perf-${key}`}
      />
    </label>
  );

  return (
    <div className="perf-panel" data-testid="perf-panel">
      <section>
        <h3 className="legend-heading">Live (last 240 frames)</h3>
        <dl className="stats perf-live" data-testid="perf-live">
          <dt>FPS</dt>
          <dd>{perf.fps}</dd>
          <dt>Frame avg / P95</dt>
          <dd>
            {num(perf.frameAvgMs)} / {num(perf.frameP95Ms)} ms
          </dd>
          <dt>Frames &gt; 33 ms</dt>
          <dd>{num(perf.over33Pct)}%</dd>
          <dt>Update / render</dt>
          <dd>
            {num(perf.updateAvgMs, 2)} / {num(perf.renderAvgMs, 2)} ms
          </dd>
          <dt>Sim steps / frame</dt>
          <dd>{perf.stepsPerFrame}</dd>
          <dt>Enemies / towers</dt>
          <dd>
            {perf.entities.enemies} / {perf.entities.towers}
          </dd>
          <dt>Projectiles / effects</dt>
          <dd>
            {perf.entities.projectiles} / {perf.entities.effects}
          </dd>
          <dt>JS heap</dt>
          <dd>{perf.heapMb === null ? 'n/a' : `${perf.heapMb} MB`}</dd>
        </dl>
      </section>

      <section>
        <h3 className="legend-heading">Optimizations</h3>
        <div className="perf-opts" data-testid="perf-opts">
          {OPTIMIZATION_LABELS.map(([key, text, hint]) => (
            <label key={key} className="perf-check" title={hint}>
              <input
                type="checkbox"
                checked={perf.optimizations[key]}
                disabled={running}
                onChange={(e) => engine()?.setOptimizations({ ...perf.optimizations, [key]: e.target.checked })}
                data-testid={`opt-${key}`}
              />
              <span>{text}</span>
            </label>
          ))}
        </div>
        <p className="muted perf-note">Applies immediately, also to the running scenario. Gameplay is identical either way (tested).</p>
      </section>

      <section>
        <h3 className="legend-heading">Scenario</h3>
        <div className="perf-presets">
          {STRESS_PRESETS.map((p) => (
            <button
              key={p.enemies}
              type="button"
              className="secondary"
              disabled={running}
              onClick={() => setSettings({ ...p })}
            >
              {p.enemies}/{p.towers}/{p.projectiles}
            </button>
          ))}
        </div>
        <div className="perf-grid">
          {field('enemies', 'Enemies')}
          {field('towers', 'Towers')}
          {field('projectiles', 'Projectiles')}
          {field('seed', 'Seed')}
          <label className="perf-field">
            <span>Warm-up s</span>
            <input type="number" min={0} value={warmup} disabled={running} onChange={(e) => setWarmup(Number(e.target.value) || 0)} />
          </label>
          <label className="perf-field">
            <span>Measure s</span>
            <input type="number" min={1} value={duration} disabled={running} onChange={(e) => setDuration(Math.max(1, Number(e.target.value) || 1))} data-testid="perf-duration" />
          </label>
          <label className="perf-field">
            <span>Runs</span>
            <input type="number" min={1} value={repetitions} disabled={running} onChange={(e) => setRepetitions(Math.max(1, Number(e.target.value) || 1))} data-testid="perf-runs" />
          </label>
          <label className="perf-field">
            <span>Label</span>
            <input type="text" value={label} disabled={running} onChange={(e) => setLabel(e.target.value)} />
          </label>
        </div>
        <div className="perf-actions">
          <button type="button" className="secondary" disabled={running} onClick={() => engine()?.loadStressScenario(settings)}>
            Load
          </button>
          {running ? (
            <button type="button" className="danger" onClick={() => engine()?.stopBenchmark()} data-testid="perf-stop">
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                engine()?.startBenchmark({
                  ...settings,
                  optimizations: perf.optimizations,
                  warmupSeconds: warmup,
                  durationSeconds: duration,
                  repetitions,
                  label,
                })
              }
              data-testid="perf-run"
            >
              Run benchmark
            </button>
          )}
        </div>
        <p className="muted perf-status" data-testid="perf-status">
          {perf.status.phase === 'warmup' && `Run ${perf.status.run}/${perf.status.runs}: warming up… ${perf.status.secondsLeft}s`}
          {perf.status.phase === 'recording' && `Run ${perf.status.run}/${perf.status.runs}: recording… ${perf.status.secondsLeft}s`}
          {perf.status.phase === 'done' && 'Done.'}
          {perf.status.phase === 'idle' && 'Idle. Keep this tab focused and visible while measuring.'}
        </p>
      </section>

      {perf.results.length > 0 && (
        <section>
          <h3 className="legend-heading">Results</h3>
          <table className="perf-table" data-testid="perf-results">
            <thead>
              <tr>
                <th>Run</th>
                <th>Opt</th>
                <th>E/T/P</th>
                <th>FPS</th>
                <th>P95</th>
                <th>&gt;33</th>
                <th>Sim</th>
              </tr>
            </thead>
            <tbody>
              {perf.results.map((r) => (
                <tr key={r.timestamp + r.run} className={r === median ? 'perf-median' : undefined}>
                  <td>
                    {r.label} #{r.run}
                  </td>
                  <td>{optimizationName(r.optimizations)}</td>
                  <td>
                    {r.measuredCounts.enemies}/{r.measuredCounts.towers}/{r.measuredCounts.projectiles}
                  </td>
                  <td>{num(r.avgFps)}</td>
                  <td>{num(r.frame.p95)}</td>
                  <td>{num(r.frame.over33Pct)}%</td>
                  <td>{Math.round(r.simSpeed * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted perf-note">Highlighted: median run (by FPS) for label “{label}”.</p>
          <div className="perf-actions">
            <button type="button" className="secondary" onClick={() => downloadJson(perf.results)} data-testid="perf-export">
              Export JSON
            </button>
            <button
              type="button"
              className="secondary"
              disabled={!median}
              onClick={() => {
                if (!median) return;
                void navigator.clipboard.writeText(toMarkdownRow(median)).then(() => setCopied(true));
              }}
            >
              {copied ? 'Copied!' : 'Copy median row'}
            </button>
            <button type="button" className="secondary" onClick={() => engine()?.clearBenchmarkResults()}>
              Clear
            </button>
          </div>
        </section>
      )}

      <section>
        <h3 className="legend-heading">Environment</h3>
        <dl className="stats perf-env">
          <dt>Browser</dt>
          <dd>{perf.environment.browser}</dd>
          <dt>OS</dt>
          <dd>{perf.environment.os}</dd>
          <dt>CPU cores</dt>
          <dd>{perf.environment.logicalCpuCores}</dd>
          <dt>RAM (approx.)</dt>
          <dd>{perf.environment.deviceMemoryGb === 'unknown' ? 'unknown' : `${perf.environment.deviceMemoryGb} GB`}</dd>
          <dt>Viewport / DPR</dt>
          <dd>
            {perf.environment.viewport} @ {perf.environment.devicePixelRatio}
          </dd>
          <dt>Canvas</dt>
          <dd>{perf.environment.canvasBackingStore}</dd>
          <dt>Build</dt>
          <dd>{perf.environment.build}</dd>
        </dl>
      </section>
    </div>
  );
}
