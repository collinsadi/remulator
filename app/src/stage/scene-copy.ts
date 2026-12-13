// A copy of the scene for the glass to read.
//
// The glass kit bends a picture of the page that it paints itself, and it can paint a canvas. But
// the scene's own canvas only holds its picture until the frame has been shown, so read at any
// other moment it is empty. This keeps a plain canvas beneath it and copies each finished frame
// in, in the same task that drew it. The kit reads the copy; the scene's canvas is marked for it
// to skip. Nothing is copied while the scene is still, nothing at all when no glass is drawn, and
// of a scene that moves gently only the frames the glass looks at.
import { sceneLooked } from './activity';
import type { Stage } from './stage';

export interface SceneCopyOptions {
  /** Whatever draws the scene, and says when it has drawn a frame: the people's stage, or the rat's. */
  stage: Pick<Stage, 'onFrame'>;
  source: HTMLCanvasElement;
  copy: HTMLCanvasElement;
  /** Copy pixels for each CSS pixel. The glass softens what it shows, so one is enough. */
  scale?: number;
}

export function keepSceneCopy({ stage, source, copy, scale = 1 }: SceneCopyOptions): () => void {
  const context = copy.getContext('2d', { alpha: false });
  if (!context) return () => {};

  function fit() {
    const width = Math.max(1, Math.round(source.clientWidth * scale));
    const height = Math.max(1, Math.round(source.clientHeight * scale));
    if (copy.width !== width || copy.height !== height) {
      copy.width = width;
      copy.height = height;
    }
  }

  const stop = stage.onFrame(() => {
    // Whoever says when the glass looks has heard of this frame already: it was told of the stage first.
    if (!sceneLooked()) return;
    fit();
    context.drawImage(source, 0, 0, copy.width, copy.height);
  });
  return stop;
}
