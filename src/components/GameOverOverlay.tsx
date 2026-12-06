import type { HudSnapshot } from '../game/engine';

interface GameOverOverlayProps {
  snapshot: HudSnapshot | null;
  onPlayAgain: () => void;
}

/** Covers the battlefield when the game ends. Rendered only for victory/defeat. */
export function GameOverOverlay({ snapshot, onPlayAgain }: GameOverOverlayProps) {
  if (!snapshot || (snapshot.phase !== 'victory' && snapshot.phase !== 'defeat')) return null;
  const won = snapshot.phase === 'victory';

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="game-over-title" data-testid="game-over">
      <div className="overlay-card">
        <h2 id="game-over-title" className={won ? 'overlay-title win' : 'overlay-title lose'}>
          {won ? 'Victory' : 'Base destroyed'}
        </h2>
        <p>
          {won
            ? `All ${snapshot.totalWaves} waves cleared with ${snapshot.baseHealth} base health left.`
            : `You held out until wave ${snapshot.wave} of ${snapshot.totalWaves}.`}
        </p>
        <p className="overlay-score">
          Score <strong>{snapshot.score}</strong>
        </p>
        {/* autoFocus: Enter / Space immediately plays again. */}
        <button type="button" onClick={onPlayAgain} autoFocus data-testid="play-again">
          Play again
        </button>
      </div>
    </div>
  );
}
