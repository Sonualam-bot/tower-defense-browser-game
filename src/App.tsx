import { GameCanvas } from './components/GameCanvas';

// Milestone 1: the layout shell from the wireframe. The side panels are
// placeholders; they become real components (GameHUD, TowerShop,
// TowerUpgradePanel, controls) in later milestones.
export default function App() {
  return (
    <div className="app">
      <header className="panel hud">
        <h1 className="title">Neon Bastion</h1>
        <div className="hud-stats">
          <span>Base —</span>
          <span>Credits —</span>
          <span>Score —</span>
          <span>Wave —</span>
        </div>
      </header>

      <aside className="panel shop">
        <h2>Tower shop</h2>
        <p className="muted">Towers arrive in Milestone 4.</p>
      </aside>

      <main className="board">
        <GameCanvas />
      </main>

      <aside className="panel selected">
        <h2>Selected</h2>
        <p className="muted">Nothing selected.</p>
      </aside>

      <footer className="panel controls">
        <p className="muted">Wave, pause, restart and speed controls arrive in Milestones 3–5.</p>
      </footer>
    </div>
  );
}
