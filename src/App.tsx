import { useRef, useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import { GameControls } from './components/GameControls';
import { GameHUD } from './components/GameHUD';
import { GameOverOverlay } from './components/GameOverOverlay';
import { PerformancePanel } from './components/PerformancePanel';
import { TowerShop } from './components/TowerShop';
import { TowerUpgradePanel } from './components/TowerUpgradePanel';
import type { GameEngine, HudSnapshot } from './game/engine';
import { SHORTCUTS, useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';

// Data flow between React and the engine:
//   commands DOWN:   UI event / key press -> engineRef.current.someCommand()
//   snapshots UP:    engine -> onHudUpdate(snapshot) at most ~10x per second
// React never mutates game state and never holds enemies in state.
// Benchmark mode is opt-in via the URL (?bench), so players never see it.
const BENCH_MODE = new URLSearchParams(window.location.search).has('bench');

export default function App() {
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  useKeyboardShortcuts(engineRef);

  return (
    <div className={BENCH_MODE ? 'app app-bench' : 'app'}>
      <header className="panel hud">
        <h1 className="title">Neon Bastion</h1>
        <GameHUD snapshot={hud} />
      </header>

      <aside className="panel shop">
        <h2>Tower shop</h2>
        <TowerShop
          snapshot={hud}
          onSelect={(type) => engineRef.current?.togglePlacement(type)}
          onCancel={() => engineRef.current?.cancelAction()}
        />
        <h2 className="shortcuts-title">Keyboard</h2>
        <dl className="shortcuts">
          {SHORTCUTS.map(([key, action]) => (
            <div key={key}>
              <dt>
                <kbd>{key}</kbd>
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
      </aside>

      <main className="board">
        <GameCanvas engineRef={engineRef} onHudUpdate={setHud} perfReporting={BENCH_MODE} />
        {hud?.notice && (
          <div className="notice" role="status" data-testid="notice">
            {hud.notice}
          </div>
        )}
        {hud?.paused && (
          <div className="paused-banner" role="status" data-testid="paused-banner">
            Paused · press Space to resume
          </div>
        )}
        <GameOverOverlay snapshot={hud} onPlayAgain={() => engineRef.current?.restart()} />
      </main>

      <aside className="panel selected">
        {BENCH_MODE ? (
          <>
            <h2>Performance</h2>
            <PerformancePanel perf={hud?.perf ?? null} engine={() => engineRef.current} />
          </>
        ) : (
          <>
            <h2>Selected</h2>
            <TowerUpgradePanel
              snapshot={hud}
              onUpgrade={() => engineRef.current?.upgradeSelected()}
              onSell={() => engineRef.current?.sellSelected()}
              onDeselect={() => engineRef.current?.cancelAction()}
            />
          </>
        )}
      </aside>

      <footer className="panel controls">
        <GameControls
          snapshot={hud}
          onStartWave={() => engineRef.current?.startNextWave()}
          onTogglePause={() => engineRef.current?.togglePause()}
          onSetSpeed={(speed) => engineRef.current?.setSpeed(speed)}
          onRestart={() => engineRef.current?.restart()}
        />
      </footer>
    </div>
  );
}
