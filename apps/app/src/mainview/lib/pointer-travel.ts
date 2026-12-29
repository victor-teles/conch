import { getPlatform } from "./platform";

interface ScreenPoint {
  screenX: number;
  screenY: number;
}

let last: ScreenPoint | null = null;

// Windows sends a move to a window that opens under a still pointer. That one
// only tells where the pointer rests.
const movesOnOpen = (): boolean => getPlatform() === "windows";

// WebKit replays a pointer move whenever content scrolls under a still
// cursor. Only a pointer that really moved may pick a row, so scrolling (by
// wheel or by arrow keys) never hands the selection to the row underneath.
export const isPointerTravel = (event: ScreenPoint): boolean => {
  const moved =
    last === null
      ? !movesOnOpen()
      : last.screenX !== event.screenX || last.screenY !== event.screenY;
  last = { screenX: event.screenX, screenY: event.screenY };
  return moved;
};

// Call it when the window hides: the pointer may rest elsewhere next time.
export const forgetRestingPointer = (): void => {
  if (movesOnOpen()) {
    last = null;
  }
};
