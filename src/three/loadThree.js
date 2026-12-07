const THREE_MODULE_URL = 'https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js';

/**
 * Creates a cached dynamic ESM loader. The factory is exported so cache and
 * retry semantics can be tested without fetching the CDN module in Vitest.
 */
export function createThreeLoader(importer = () => import(/* @vite-ignore */ THREE_MODULE_URL), hasWindow = () => typeof window !== 'undefined') {
  let threePromise = null;

  return function loadThree() {
    if (!hasWindow()) {
      return Promise.reject(new Error('no-window'));
    }
    if (!threePromise) {
      threePromise = Promise.resolve()
        .then(importer)
        .catch((error) => {
          threePromise = null;
          throw error;
        });
    }
    return threePromise;
  };
}

export const loadThree = createThreeLoader();
