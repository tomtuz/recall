// One sender for all tabs. Older browsers can claim the queue in a short,
// serialized IndexedDB transaction. No account data goes in this database.
const name = "recall-review-sync";
const leaseMs = 120_000;

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("sender");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function claim(db: IDBDatabase, id: string, release = false) {
  return new Promise<boolean>((resolve, reject) => {
    const tx = db.transaction("sender", "readwrite");
    const store = tx.objectStore("sender");
    const current = store.get(name);
    let ours = false;
    current.onsuccess = () => {
      const owner = current.result;
      if (release) {
        if (owner?.id === id) store.delete(name);
      } else if (!owner || owner.id === id || owner.until <= Date.now()) {
        store.put({ id, until: Date.now() + leaseMs }, name);
        ours = true;
      }
    };
    tx.oncomplete = () => resolve(ours);
    tx.onabort = () => reject(tx.error);
  });
}

type Job = (renew?: () => Promise<boolean>) => Promise<number>;
let running: Promise<number> | undefined;

async function fallback(send: Job) {
  // Without shared storage for coordination, leave ratings queued in a browser.
  if (typeof indexedDB === "undefined") return typeof window === "undefined" ? send() : 0;
  const db = await open().catch(() => null);
  if (!db) return 0;
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
  const renew = () => claim(db, id).catch(() => false);
  try {
    if (!(await renew())) return 0;
    return await send(renew);
  } finally {
    await claim(db, id, true).catch(() => {});
    db.close();
  }
}

export function withReviewLock(send: Job) {
  if (running) return running;
  const work =
    typeof navigator !== "undefined" && navigator.locks
      ? navigator.locks.request(name, () => send())
      : fallback(send);
  running = work.finally(() => {
    running = undefined;
  });
  return running;
}
