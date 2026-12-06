import type { HudSnapshot } from '../game/engine';

interface GameHUDProps {
  snapshot: HudSnapshot | null;
}

/** Top bar. Pure display of the latest engine snapshot. */
export function GameHUD({ snapshot }: GameHUDProps) {
  if (!snapshot) return <div className="hud-stats" />;

  const low = snapshot.baseHealth <= snapshot.maxBaseHealth * 0.3;
  const wave = snapshot.wave === 0 ? '—' : `${snapshot.wave} / ${snapshot.totalWaves}`;

  return (
    <div className="hud-stats">
      <span className={low ? 'stat stat-danger' : 'stat'} data-testid="base-health">
        Base <strong>{`${snapshot.baseHealth} / ${snapshot.maxBaseHealth}`}</strong>
      </span>
      <span className="stat" data-testid="credits">
        Credits <strong>{snapshot.benchmarkScenario ? '∞' : snapshot.credits}</strong>
      </span>
      <span className="stat" data-testid="score">
        Score <strong>{snapshot.score}</strong>
      </span>
      <span className="stat" data-testid="wave">
        Wave <strong>{wave}</strong>
      </span>
      <span className="stat" data-testid="enemy-count">
        Enemies <strong>{snapshot.enemyCount}</strong>
      </span>
    </div>
  );
}
