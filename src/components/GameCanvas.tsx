import { useEffect, useRef } from 'react';
import { GameEngine } from '../game/engine';

/**
 * The bridge between React and the engine.
 *
 * React renders this component once; the canvas pixels are then driven
 * entirely by the engine's loop. No React state changes per frame.
 */
export function GameCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const engine = new GameEngine(canvas);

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

    // Cleanup runs on unmount. In development, React StrictMode mounts,
    // unmounts and remounts every component on purpose. If this cleanup were
    // missing we would end up with TWO loops drawing to the same canvas.
    return () => {
      observer.disconnect();
      engine.dispose();
    };
  }, []);

  return (
    <div ref={containerRef} className="canvas-container">
      <canvas ref={canvasRef} className="game-canvas" aria-label="Tower defense battlefield" />
    </div>
  );
}
