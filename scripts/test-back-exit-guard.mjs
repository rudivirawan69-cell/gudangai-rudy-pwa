import assert from 'node:assert/strict';
import test from 'node:test';
import { installBackExitGuard } from '../src/utils/backExitGuard.js';

class FakeWindow extends EventTarget {
  constructor() {
    super();
    this.location = { href: 'https://gudangai.example/' };
    this.history = {
      state: null,
      entries: [],
      pushState: (state) => {
        this.history.state = state;
        this.history.entries.push(state);
      },
    };
  }

  pressBack() {
    this.history.state = null;
    this.dispatchEvent(new Event('popstate'));
  }
}

test('root back action asks for confirmation, second press is allowed', () => {
  const fakeWindow = new FakeWindow();
  let prompts = 0;
  const cleanup = installBackExitGuard({
    windowRef: fakeWindow,
    onExitPrompt: () => { prompts += 1; },
  });

  assert.equal(fakeWindow.history.entries.length, 1);
  fakeWindow.pressBack();
  assert.equal(prompts, 1);
  assert.equal(fakeWindow.history.entries.length, 2);

  fakeWindow.pressBack();
  assert.equal(prompts, 1);
  assert.equal(fakeWindow.history.entries.length, 2);
  cleanup();
});

test('screen-level back navigation takes priority over exit confirmation', () => {
  const fakeWindow = new FakeWindow();
  let navigations = 0;
  let prompts = 0;
  const cleanup = installBackExitGuard({
    windowRef: fakeWindow,
    onNavigateBack: () => {
      navigations += 1;
      return true;
    },
    onExitPrompt: () => { prompts += 1; },
  });

  fakeWindow.pressBack();
  assert.equal(navigations, 1);
  assert.equal(prompts, 0);
  assert.equal(fakeWindow.history.entries.length, 2);
  cleanup();
});

test('cleanup removes the popstate handler', () => {
  const fakeWindow = new FakeWindow();
  let prompts = 0;
  const cleanup = installBackExitGuard({
    windowRef: fakeWindow,
    onExitPrompt: () => { prompts += 1; },
  });

  cleanup();
  fakeWindow.pressBack();
  assert.equal(prompts, 0);
});
