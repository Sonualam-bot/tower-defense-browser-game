import type { HudSnapshot } from '../game/engine';
import { EnemyLegend } from './EnemyLegend';

interface TowerUpgradePanelProps {
  snapshot: HudSnapshot | null;
  onUpgrade: () => void;
  onSell: () => void;
  onDeselect: () => void;
}

/** Right panel: stats of the selected tower, plus Upgrade and Sell. */
export function TowerUpgradePanel({ snapshot, onUpgrade, onSell, onDeselect }: TowerUpgradePanelProps) {
  const t = snapshot?.selected;
  if (!snapshot || !t) {
    return (
      <>
        <p className="muted">Click a tower to select it.</p>
        <EnemyLegend nextWave={snapshot?.nextWave ?? null} />
      </>
    );
  }

  const canAfford = t.upgradeCost !== null && snapshot.credits >= t.upgradeCost;

  return (
    <div className="upgrade-panel" data-testid="selected-panel">
      <p className="selected-title">
        <strong>{t.name}</strong> <span className="muted">Level {t.level} / {t.maxLevel}</span>
      </p>
      <dl className="stats">
        <dt>Damage</dt>
        <dd>{t.damage}</dd>
        <dt>Range</dt>
        <dd>{t.range}</dd>
        <dt>Shots / s</dt>
        <dd>{t.fireRate}</dd>
        {t.splashRadius > 0 && (
          <>
            <dt>Splash</dt>
            <dd>{t.splashRadius}</dd>
          </>
        )}
        {t.chainCount > 0 && (
          <>
            <dt>Chain</dt>
            <dd>{t.chainCount} targets</dd>
          </>
        )}
      </dl>
      <button type="button" onClick={onUpgrade} disabled={!canAfford} data-testid="upgrade">
        {t.upgradeCost === null ? 'Max level' : `Upgrade (${t.upgradeCost})`}
      </button>
      <button type="button" className="secondary" onClick={onSell} data-testid="sell">
        Sell (+{t.sellValue})
      </button>
      <button type="button" className="secondary" onClick={onDeselect} data-testid="deselect">
        Close (Esc)
      </button>
    </div>
  );
}
