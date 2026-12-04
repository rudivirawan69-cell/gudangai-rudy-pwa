export const BACK_EXIT_PROMPT_EVENT = 'gudangai-back-exit-prompt';

const HISTORY_MARKER = '__gudangaiBackExitGuard';

/**
 * Protects an installed PWA from accidental Android/browser back exits.
 * The first back action is delegated to the current screen; at the root,
 * a second press within the confirmation window is allowed to leave.
 */
export function installBackExitGuard({
  windowRef = typeof window !== 'undefined' ? window : null,
  onNavigateBack = () => false,
  onExitPrompt = () => {},
  confirmWindowMs = 1800,
} = {}) {
  if (!windowRef?.history?.pushState || !windowRef?.addEventListener) {
    return () => {};
  }

  let lastBackAt = 0;

  const pushGuardEntry = () => {
    const currentState = windowRef.history.state;
    const state = currentState && typeof currentState === 'object' ? currentState : {};
    windowRef.history.pushState(
      { ...state, [HISTORY_MARKER]: true },
      '',
      windowRef.location?.href,
    );
  };

  if (windowRef.history.state?.[HISTORY_MARKER] !== true) {
    pushGuardEntry();
  }

  const handlePopState = () => {
    let navigationHandled = false;
    try {
      navigationHandled = onNavigateBack() === true;
    } catch (_) {
      navigationHandled = false;
    }

    if (navigationHandled) {
      lastBackAt = 0;
      pushGuardEntry();
      return;
    }

    const now = Date.now();
    if (lastBackAt > 0 && now - lastBackAt <= confirmWindowMs) {
      lastBackAt = 0;
      return;
    }

    lastBackAt = now;
    onExitPrompt();
    pushGuardEntry();
  };

  windowRef.addEventListener('popstate', handlePopState);
  return () => windowRef.removeEventListener('popstate', handlePopState);
}
