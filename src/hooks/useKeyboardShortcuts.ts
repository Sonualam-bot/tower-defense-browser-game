import { useEffect, type RefObject } from 'react';
import type { GameEngine } from '../game/engine';

/** Shown in the UI so the shortcuts are discoverable. */
export const SHORTCUTS: ReadonlyArray<[key: string, action: string]> = [
  ['Space', 'Pause / resume'],
  ['N', 'Start next wave'],
  ['F', 'Cycle speed'],
  ['1 2 3', 'Pulse / Cannon / Tesla'],
  ['U', 'Upgrade selected'],
  ['Esc', 'Cancel / deselect'],
];

/**
 * All keyboard shortcuts in one place. Each key just calls an engine
 * command, the same commands the buttons use, so keyboard and mouse can
 * never behave differently.
 */
export function useKeyboardShortcuts(engineRef: RefObject<GameEngine | null>): void {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      // Leave browser shortcuts (Ctrl+R, Cmd+F...) alone, and ignore
      // auto-repeat so holding Space doesn't flicker pause on and off.
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const engine = engineRef.current;
      if (!engine) return;

      switch (event.key) {
        case ' ':
          // On the game-over screen let Space activate the focused
          // "Play again" button normally.
          if (engine.isGameOver()) return;
          // Otherwise Space always means pause. preventDefault stops it
          // also "clicking" whichever button happens to have focus (e.g.
          // Upgrade) and stops the page from scrolling.
          event.preventDefault();
          engine.togglePause();
          break;
        case 'Escape':
          engine.cancelAction();
          break;
        case 'n':
        case 'N':
          engine.startNextWave();
          break;
        case 'f':
        case 'F':
          engine.cycleSpeed();
          break;
        case '1':
          engine.togglePlacement('pulse');
          break;
        case '2':
          engine.togglePlacement('cannon');
          break;
        case '3':
          engine.togglePlacement('tesla');
          break;
        case 'u':
        case 'U':
          engine.upgradeSelected();
          break;
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [engineRef]);
}
