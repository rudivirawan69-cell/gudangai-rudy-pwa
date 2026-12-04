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
      backCalls: 0,
      pushState: (state) => {
        this.history.state = state;
        this.history.entries.push(state);
      },
      back: () => { this.history.backCalls += 1; },
    };
  }

  pressBack() {
    this.history.state = null;
    this.dispatchEvent(new Event('popstate'));
  }
}

test('root back action opens an explicit confirmation and cancel keeps the guard', () => {
  const fakeWindow = new FakeWindow();
  let prompt = null;
  const cleanup = installBackExitGuard({
    windowRef: fakeWindow,
    onExitPrompt: (value) => { prompt = value; },
  });

  assert.equal(fakeWindow.history.entries.length, 1);
  fakeWindow.pressBack();
  assert.equal(typeof prompt?.confirmExit, 'function');
  assert.equal(fakeWindow.history.entries.length, 2);
  assert.equal(fakeWindow.history.backCalls, 0);

  // Cancel is a UI action: not invoking confirmExit leaves the guard installed.
  fakeWindow.pressBack();
  assert.equal(typeof prompt?.confirmExit, 'function');
  assert.equal(fakeWindow.history.entries.length, 3);
  assert.equal(fakeWindow.history.backCalls, 0);
  cleanup();
});

test('explicit confirmation disarms the guard and requests one browser back', () => {
  const fakeWindow = new FakeWindow();
  let prompt = null;
  const cleanup = installBackExitGuard({
    windowRef: fakeWindow,
    onExitPrompt: (value) => { prompt = value; },
  });

  fakeWindow.pressBack();
  prompt.confirmExit();
  prompt.confirmExit();

  assert.equal(fakeWindow.history.backCalls, 1);
  fakeWindow.pressBack();
  assert.equal(fakeWindow.history.backCalls, 1);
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
