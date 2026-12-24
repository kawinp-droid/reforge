/**
 * Where pictures and sounds are fetched from, and how they are kept for offline play. In a build each
 * address carries a hash of the file's content (vite.config.ts), so the service worker may keep it for
 * good: a changed file has a new address. vite.config.ts imports this too.
 */
export const FILE_CACHE = 'reforge-files';
export const FILE_URL = /\/(assets\/[^/?]+\.webp|audio\/[^/?]+\.mp3)(\?v=\w+)?$/;

export function fileUrl(path: string): string {
  // not defined under the tests
  const hash = typeof __FILE_HASHES__ === 'undefined' ? undefined : __FILE_HASHES__[path];
  return `${import.meta.env.BASE_URL}${path}${hash ? `?v=${hash}` : ''}`;
}

/**
 * On the first visit most pictures arrive before the service worker is there to keep them: put those in
 * its cache too, so that one online session is enough to play offline. Also drops replaced versions.
 */
export function keepFiles(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !('caches' in window)) return;
  void navigator.serviceWorker.ready.then(async () => {
    const cache = await caches.open(FILE_CACHE);
    const current = new Set(Object.keys(__FILE_HASHES__).map(path => new URL(fileUrl(path), location.href).href));
    for (const request of await cache.keys()) if (!current.has(request.url)) await cache.delete(request);
    let queue: Promise<unknown> = Promise.resolve();
    const keep = async (url: string) => {
      if (current.has(url) && !(await cache.match(url))) await cache.add(url);
    };
    new PerformanceObserver(list => {
      for (const { name } of list.getEntries()) queue = queue.then(() => keep(name)).catch(() => undefined);
    }).observe({ type: 'resource', buffered: true });
  }).catch(() => undefined);
}
