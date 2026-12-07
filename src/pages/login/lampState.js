export const INITIAL_LAMP_STATE = true;
export const LAMP_DRAG_THRESHOLD_PX = 32;

export function shouldToggleLamp(startY, endY) {
  return Number.isFinite(startY)
    && Number.isFinite(endY)
    && endY - startY >= LAMP_DRAG_THRESHOLD_PX;
}
