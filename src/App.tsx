import { useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import { GameHUD } from './components/GameHUD';
import type { HudSnapshot } from './game/engine';

// The layout shell from the wireframe. Side panels are still placeholders;
// they become real components (TowerShop, TowerUpgradePanel, controls) in
// later milestones.
export default function App() {
  // The ONLY game data React holds: a small snapshot, refreshed at most
  // ~10 times per second. Enemies themselves never enter React state.
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  return (
    <div className="app">
      <header className="panel hud">
        <h1 className="title">Neon Bastion</h1>
        <GameHUD snapshot={hud} />
      </header>

      <aside className="panel shop">
        <h2>Tower shop</h2>
        <p className="muted">Towers arrive in Milestone 4.</p>
      </aside>

      <main className="board">
        <GameCanvas onHudUpdate={setHud} />
      </main>

      <aside className="panel selected">
        <h2>Selected</h2>
        <p className="muted">Nothing selected.</p>
      </aside>

      <footer className="panel controls">
        <p className="muted">
          Demo mode: enemies spawn on a loop. Click an enemy to damage it (temporary until towers exist).
        </p>
      </footer>
    </div>
  );
}
