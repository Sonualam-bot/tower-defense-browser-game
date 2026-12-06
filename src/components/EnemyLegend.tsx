import type { CSSProperties } from 'react';
import { ENEMY_STATS } from '../game/config';
import type { WavePreview } from '../game/engine';
import type { EnemyType } from '../game/types';

const ENEMY_INFO: ReadonlyArray<{ type: EnemyType; name: string; trait: string }> = [
  { type: 'scout', name: 'Scout', trait: 'Basic' },
  { type: 'grunt', name: 'Grunt', trait: 'Sturdy' },
  { type: 'runner', name: 'Runner', trait: 'Very fast' },
  { type: 'tank', name: 'Tank', trait: 'Very tough, slow' },
];

/** Small CSS shape matching the enemy's silhouette on the canvas. */
function EnemyIcon({ type }: { type: EnemyType }) {
  return (
    <span
      className={`enemy-icon enemy-icon-${type}`}
      style={{ '--enemy-color': ENEMY_STATS[type].color } as CSSProperties}
      aria-hidden="true"
    />
  );
}

/** Shown in the right panel when no tower is selected. */
export function EnemyLegend({ nextWave }: { nextWave: WavePreview | null }) {
  return (
    <div className="legend">
      {nextWave && (
        <section data-testid="next-wave">
          <h3 className="legend-heading">
            Next: wave {nextWave.number}
            {nextWave.label && <span className="wave-tag">{nextWave.label}</span>}
          </h3>
          <ul className="legend-list">
            {ENEMY_INFO.filter((e) => nextWave.counts[e.type] > 0).map((e) => (
              <li key={e.type}>
                <EnemyIcon type={e.type} />
                <span>{e.name}</span>
                <span className="legend-count">× {nextWave.counts[e.type]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="legend-heading">Enemy types</h3>
        <ul className="legend-list">
          {ENEMY_INFO.map((e) => (
            <li key={e.type}>
              <EnemyIcon type={e.type} />
              <span>{e.name}</span>
              <span className="muted legend-trait">{e.trait}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
