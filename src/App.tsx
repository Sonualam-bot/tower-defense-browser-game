import { useRef, useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import { GameHUD } from './components/GameHUD';
import { TowerShop } from './components/TowerShop';
import { TowerUpgradePanel } from './components/TowerUpgradePanel';
import { WaveControls } from './components/WaveControls';
import type { GameEngine, HudSnapshot } from './game/engine';

// Data flow between React and the engine:
//   commands DOWN:   UI event -> engineRef.current.someCommand()
//   snapshots UP:    engine -> onHudUpdate(snapshot) at most ~10x per second
// React never mutates game state and never holds enemies in state.
export default function App() {
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  return (
    <div className="app">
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
      </aside>

      <main className="board">
        <GameCanvas engineRef={engineRef} onHudUpdate={setHud} />
        {hud?.notice && (
          <div className="notice" role="status" data-testid="notice">
            {hud.notice}
          </div>
        )}
      </main>

      <aside className="panel selected">
        <h2>Selected</h2>
        <TowerUpgradePanel
          snapshot={hud}
          onUpgrade={() => engineRef.current?.upgradeSelected()}
          onSell={() => engineRef.current?.sellSelected()}
          onDeselect={() => engineRef.current?.cancelAction()}
        />
      </aside>

      <footer className="panel controls">
        <WaveControls snapshot={hud} onStartWave={() => engineRef.current?.startNextWave()} />
      </footer>
    </div>
  );
}
