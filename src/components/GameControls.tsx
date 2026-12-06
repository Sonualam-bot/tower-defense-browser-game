import { useState } from 'react';
import type { GameSpeed, HudSnapshot } from '../game/engine';

interface GameControlsProps {
  snapshot: HudSnapshot | null;
  onStartWave: () => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: GameSpeed) => void;
  onRestart: () => void;
}

const SPEEDS: GameSpeed[] = [1, 2, 3];

/** Bottom bar: wave control, pause, speed, restart, and the current status. */
export function GameControls({ snapshot, onStartWave, onTogglePause, onSetSpeed, onRestart }: GameControlsProps) {
  // Restarting mid-game throws away progress, so it takes two clicks.
  // This is pure UI state, so it lives in React, not in the engine.
  const [confirmingRestart, setConfirmingRestart] = useState(false);

  if (!snapshot) return null;
  const { phase, wave, totalWaves, waveLabel, buildSecondsLeft, paused, speed } = snapshot;
  const gameOver = phase === 'victory' || phase === 'defeat';

  // The wave button doubles as the wave indicator, so its label always
  // says what is happening. Its width is fixed in CSS, so changing the label
  // never shifts the buttons next to it.
  let waveButtonLabel: string;
  let status: string;
  switch (phase) {
    case 'wave':
      if (snapshot.benchmarkScenario) {
        waveButtonLabel = 'Benchmark scenario';
        status = '';
        break;
      }
      waveButtonLabel = `Wave ${wave} in progress`;
      status = waveLabel ? `${waveLabel} wave` : ''; // themed waves get a callout
      break;
    case 'build':
      waveButtonLabel = `Start wave ${wave + 1} now`;
      status = `Wave ${wave + 1} begins in ${buildSecondsLeft}s`;
      break;
    case 'victory':
      waveButtonLabel = 'All waves cleared';
      status = `Victory! All ${totalWaves} waves cleared.`;
      break;
    case 'defeat':
      waveButtonLabel = 'Game over';
      status = `Defeat: the base fell on wave ${wave}.`;
      break;
  }

  return (
    <div className="game-controls">
      <button
        type="button"
        className="wave-button"
        onClick={onStartWave}
        disabled={phase !== 'build'}
        data-testid="start-wave"
      >
        {waveButtonLabel}
      </button>

      <button
        type="button"
        className="secondary"
        onClick={onTogglePause}
        disabled={gameOver}
        aria-pressed={paused}
        data-testid="pause"
      >
        {paused ? 'Resume' : 'Pause'}
      </button>

      <div className="segmented" role="group" aria-label="Game speed">
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            className={s === speed ? 'segment segment-active' : 'segment'}
            onClick={() => onSetSpeed(s)}
            disabled={gameOver}
            aria-pressed={s === speed}
            data-testid={`speed-${s}`}
          >
            {s}x
          </button>
        ))}
      </div>

      {confirmingRestart ? (
        <span className="confirm">
          Restart game?
          <button
            type="button"
            className="danger"
            onClick={() => {
              setConfirmingRestart(false);
              onRestart();
            }}
            data-testid="confirm-restart"
          >
            Yes, restart
          </button>
          <button type="button" className="secondary" onClick={() => setConfirmingRestart(false)}>
            No
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="secondary"
          onClick={() => (gameOver ? onRestart() : setConfirmingRestart(true))}
          data-testid="restart"
        >
          Restart
        </button>
      )}

      <span className={`wave-status phase-${phase}`} data-testid="wave-status">
        {status}
      </span>
    </div>
  );
}
