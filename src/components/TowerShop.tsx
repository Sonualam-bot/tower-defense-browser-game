import type { CSSProperties } from 'react';
import { TOWER_ORDER, TOWER_TYPES } from '../game/config';
import type { HudSnapshot } from '../game/engine';
import type { TowerType } from '../game/types';

interface TowerShopProps {
  snapshot: HudSnapshot | null;
  onSelect: (type: TowerType) => void;
  onCancel: () => void;
}

/** Left panel: one button per tower type. Clicking enters placement mode. */
export function TowerShop({ snapshot, onSelect, onCancel }: TowerShopProps) {
  const credits = snapshot?.credits ?? 0;
  const gameOver = snapshot?.phase === 'victory' || snapshot?.phase === 'defeat';

  return (
    <div className="shop-list">
      {TOWER_ORDER.map((type) => {
        const tower = TOWER_TYPES[type];
        const active = snapshot?.placingType === type;
        const affordable = credits >= tower.cost;
        return (
          <button
            key={type}
            type="button"
            className={`shop-item${active ? ' shop-item-active' : ''}`}
            style={{ '--tower-color': tower.color } as CSSProperties}
            onClick={() => onSelect(type)}
            disabled={gameOver || (!affordable && !active)}
            aria-pressed={active}
            data-testid={`shop-${type}`}
          >
            <span className="shop-item-header">
              <span className="shop-swatch" aria-hidden="true" />
              <span className="shop-name">{tower.name}</span>
              <span className="shop-cost">{tower.cost}</span>
            </span>
            <span className="shop-desc">{tower.description}</span>
          </button>
        );
      })}
      {snapshot?.placingType ? (
        <>
          <p className="muted shop-hint">
            Click a free cell to build. Click an existing tower to select it instead.
          </p>
          <button type="button" className="secondary" onClick={onCancel} data-testid="cancel-placement">
            Cancel (Esc)
          </button>
        </>
      ) : (
        <p className="muted shop-hint">Pick a tower, then click the map.</p>
      )}
    </div>
  );
}
