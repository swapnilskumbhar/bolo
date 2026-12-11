// The Android app's own plugins (../native), called through the bridge Capacitor injects into the
// page as window.Capacitor. The usual registerPlugin() lives in the @capacitor/core JS package,
// which this build-free web app does not bundle, so plugin() makes the same kind of object from
// the bridge's nativePromise / addListener. On the website there is no bridge: plugin() is null.

const CAP = globalThis.Capacitor;
export const isNative = () => !!CAP?.isNativePlatform?.();

/** A plugin object: plugin('BoloDb').getAll() -> Promise; .addListener(event, fn) -> Promise<{ remove }>. */
export function plugin(name) {
  if (!isNative()) return null;
  if (typeof CAP.registerPlugin === 'function') return CAP.registerPlugin(name);
  return new Proxy({}, {
    get(_, method) {
      if (method === 'then') return undefined; // not a promise, so `await plugin(...)` is safe
      if (method === 'addListener') return (event, fn) => Promise.resolve(CAP.addListener(name, event, fn));
      return (options = {}) => CAP.nativePromise(name, String(method), options);
    },
  });
}
