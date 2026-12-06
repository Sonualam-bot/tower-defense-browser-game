import type { HudSnapshot } from '../game/engine';

interface GameHUDProps {
  snapshot: HudSnapshot | null;
}

/** Top bar. Pure display of the latest engine snapshot. */
export function GameHUD({ snapshot }: GameHUDProps) {
  const health = snapshot ? `${snapshot.baseHealth} / ${snapshot.maxBaseHealth}` : '—';
  const low = snapshot !== null && snapshot.baseHealth <= snapshot.maxBaseHealth * 0.3;

  return (
    <div className="hud-stats">
      <span className={low ? 'stat stat-danger' : 'stat'} data-testid="base-health">
        Base <strong>{health}</strong>
      </span>
      <span className="stat" data-testid="enemy-count">
        Enemies <strong>{snapshot?.enemyCount ?? '—'}</strong>
      </span>
      <span className="stat muted">Credits —</span>
      <span className="stat muted">Score —</span>
      <span className="stat muted">Wave —</span>
    </div>
  );
}
