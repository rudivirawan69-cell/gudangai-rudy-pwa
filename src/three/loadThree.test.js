import { afterEach, describe, expect, it, vi } from 'vitest';
import { createThreeLoader } from './loadThree.js';

describe('shared Three.js loader', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shares one in-flight ESM import between consumers', async () => {
    const module = { Scene: class Scene {} };
    const importer = vi.fn().mockResolvedValue(module);
    const loadThree = createThreeLoader(importer, () => true);
    const first = loadThree();
    const second = loadThree();

    expect(first).toBe(second);
    await expect(first).resolves.toBe(module);
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it('rejects server-side use without invoking the importer', async () => {
    const importer = vi.fn();
    const loadThree = createThreeLoader(importer, () => false);
    await expect(loadThree()).rejects.toThrow('no-window');
    expect(importer).not.toHaveBeenCalled();
  });

  it('caches a successful module and retries after a failed import', async () => {
    const module = { WebGLRenderer: class WebGLRenderer {} };
    const importer = vi.fn()
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce(module);
    const loadThree = createThreeLoader(importer, () => true);

    await expect(loadThree()).rejects.toThrow('network unavailable');
    await expect(loadThree()).resolves.toBe(module);
    await expect(loadThree()).resolves.toBe(module);
    expect(importer).toHaveBeenCalledTimes(2);
  });
});
