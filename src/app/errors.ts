/** Turn camera and tracker failures into messages a person can act on. */

export interface FriendlyError {
  readonly title: string;
  readonly detail: string;
}

export function describeCameraError(error: unknown): FriendlyError {
  const name = error instanceof Error || isDomExceptionLike(error) ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return {
        title: 'Camera permission was refused',
        detail:
          "Allow the camera in your browser's address bar (or site settings) and try again. You can also watch the demo or play with the mouse.",
      };
    case 'NotFoundError':
    case 'OverconstrainedError':
      return {
        title: 'No camera found',
        detail: 'Plug in or enable a webcam, or play with the mouse and keyboard instead.',
      };
    case 'NotReadableError':
    case 'AbortError':
      return {
        title: 'The camera is busy',
        detail: 'Another app or tab may be using it. Close it and try again.',
      };
    default:
      return {
        title: "Couldn't start face tracking",
        detail: error instanceof Error && error.message ? error.message : 'Something went wrong starting the camera.',
      };
  }
}

function isDomExceptionLike(e: unknown): e is { name: string } {
  return typeof e === 'object' && e !== null && typeof (e as { name?: unknown }).name === 'string';
}
