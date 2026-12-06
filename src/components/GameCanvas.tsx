import { useEffect, useRef, type PointerEvent, type RefObject } from 'react';
import { GameEngine, type HudSnapshot } from '../game/engine';

interface GameCanvasProps {
  /**
   * Filled with the live engine while mounted (null otherwise). The parent
   * uses it to send commands, e.g. engineRef.current?.startNextWave().
   */
  engineRef: RefObject<GameEngine | null>;
  /** Receives throttled HUD snapshots from the engine (about 10 per second at most). */
  onHudUpdate: (snapshot: HudSnapshot) => void;
}

/**
 * The bridge between React and the engine.
 *
 * React renders this component once; the canvas pixels are then driven
 * entirely by the engine's loop. No React state changes per frame.
 */
export function GameCanvas({ engineRef, onHudUpdate }: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Keep the latest callback in a ref so the engine effect below does not
  // depend on it. If the parent passed a new function on every render, the
  // effect would otherwise tear down and rebuild the whole engine each time.
  const onHudUpdateRef = useRef(onHudUpdate);
  useEffect(() => {
    onHudUpdateRef.current = onHudUpdate;
  }, [onHudUpdate]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const engine = new GameEngine(canvas, (snapshot) => onHudUpdateRef.current(snapshot));
    engineRef.current = engine;

    // Watch the *container* (sized by CSS layout), not the window. This also
    // catches layout changes that are not window resizes (e.g. a side panel
    // appearing). The canvas is absolutely positioned inside the container, so
    // resizing the canvas can never feed back into the container's size.
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      engine.resize(width, height, window.devicePixelRatio || 1);
    });
    observer.observe(container);

    engine.start();

    // Escape backs out of placement mode (or clears the selection). Listen on
    // window so it works wherever focus is, and remove it on cleanup like
    // everything else this effect sets up.
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') engine.cancelAction();
    }
    window.addEventListener('keydown', handleKeyDown);

    // Cleanup runs on unmount. In development, React StrictMode mounts,
    // unmounts and remounts every component on purpose. If this cleanup were
    // missing we would end up with TWO loops drawing to the same canvas.
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      observer.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
    // engineRef is a stable ref object from the parent; listing it satisfies
    // the hooks rule without ever re-running this effect.
  }, [engineRef]);

  // Pointer handlers for the whole battlefield. We only convert to
  // canvas-relative CSS pixels here; the engine converts to world units.
  function toCanvas(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button === 2) {
      engineRef.current?.cancelAction(); // right-click: cancel placement / deselect
      return;
    }
    const p = toCanvas(event);
    engineRef.current?.handlePointerDown(p.x, p.y);
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const p = toCanvas(event);
    engineRef.current?.handlePointerMove(p.x, p.y);
  }

  return (
    <div ref={containerRef} className="canvas-container">
      <canvas
        ref={canvasRef}
        className="game-canvas"
        aria-label="Tower defense battlefield"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => engineRef.current?.handlePointerLeave()}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}
