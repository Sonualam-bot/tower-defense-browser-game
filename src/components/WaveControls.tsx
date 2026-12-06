import type { HudSnapshot } from '../game/engine';

interface WaveControlsProps {
  snapshot: HudSnapshot | null;
  onStartWave: () => void;
}

/**
 * Bottom bar: wave status and the "start next wave" button.
 * Pause / restart / speed join it in Milestone 5.
 */
export function WaveControls({ snapshot, onStartWave }: WaveControlsProps) {
  if (!snapshot) return null;
  const { phase, wave, totalWaves, waveLabel, buildSecondsLeft } = snapshot;

  let status: string;
  switch (phase) {
    case 'build':
      status = `Wave ${wave + 1} begins in ${buildSecondsLeft}s`;
      break;
    case 'wave':
      status = `Wave ${wave}${waveLabel ? ` · ${waveLabel}` : ''} in progress`;
      break;
    case 'victory':
      status = `Victory! All ${totalWaves} waves cleared.`;
      break;
    case 'defeat':
      status = `Defeat: the base fell on wave ${wave}.`;
      break;
  }

  return (
    <div className="wave-controls">
      <button type="button" onClick={onStartWave} disabled={phase !== 'build'}>
        {phase === 'build' ? `Start wave ${wave + 1} now` : 'Start wave'}
      </button>
      <span className={`wave-status phase-${phase}`} data-testid="wave-status">
        {status}
      </span>
      <span className="muted hint">Temporary: click enemies to damage them (towers arrive in Milestone 4).</span>
    </div>
  );
}
