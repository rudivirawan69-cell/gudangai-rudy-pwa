export const BACK_EXIT_PROMPT_EVENT = 'gudangai-back-exit-prompt';

const HISTORY_MARKER = '__gudangaiBackExitGuard';

/**
 * Keep browser Back inside the active app screen. At the root, request an
 * explicit one-shot confirmation; the host browser controls actual closing.
 */
export function installBackExitGuard({
  windowRef = typeof window !== 'undefined' ? window : null,
  onNavigateBack = () => false,
  onExitPrompt = () => {},
} = {}) {
  if (!windowRef?.history?.pushState || !windowRef?.addEventListener) {
    return () => {};
  }

  let disposed = false;
  let exitConfirmed = false;

  const pushGuardEntry = () => {
    const currentState = windowRef.history.state;
    const state = currentState && typeof currentState === 'object' ? currentState : {};
    windowRef.history.pushState(
      { ...state, [HISTORY_MARKER]: true },
      '',
      windowRef.location?.href,
    );
  };

  if (windowRef.history.state?.[HISTORY_MARKER] !== true) pushGuardEntry();

  const handlePopState = () => {
    if (disposed || exitConfirmed) return;

    let navigationHandled = false;
    try {
      navigationHandled = onNavigateBack() === true;
    } catch (_) {
      navigationHandled = false;
    }

    if (navigationHandled) {
      pushGuardEntry();
      return;
    }

    // Restore the guard before opening the dialog so cancel is a safe no-op.
    pushGuardEntry();
    let used = false;
    const confirmExit = () => {
      if (used || disposed) return;
      used = true;
      exitConfirmed = true;
      windowRef.removeEventListener('popstate', handlePopState);
      // Leave the guard entry. The browser decides whether the PWA/window closes.
      windowRef.history.back();
    };
    try {
      onExitPrompt({ confirmExit });
    } catch (_) {
      // A UI listener failure must never remove the navigation guard.
    }
  };

  windowRef.addEventListener('popstate', handlePopState);
  return () => {
    disposed = true;
    windowRef.removeEventListener('popstate', handlePopState);
  };
}
