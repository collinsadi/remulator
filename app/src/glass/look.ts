// Asking the glass over the scene to look at it again. This stands apart from the glass itself:
// the stage asks it from the page's first load, and the glass is loaded later, with the workbench.

/**
 * Asks every piece of glass over the scene to look at it again: each takes one new picture of
 * what is behind it on its next frame, if the one it has is old enough, and draws once.
 *
 * The kit reads what is behind still glass again when something under the glass has scrolled:
 * that is how it is told that what it bends has changed and the glass itself has not. The scene
 * is such a thing, so the scene's copy says it has scrolled. (Telling each piece of glass to
 * measure itself again does more than is wanted: the glass then goes on drawing, and takes a
 * new picture eight times a second for as long as it does.)
 */
export function lookAgain(): void {
  document.querySelector('[data-scene-copy]')?.dispatchEvent(new Event('scroll'));
}
