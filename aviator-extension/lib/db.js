let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("aviator", 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore("rounds", { keyPath: ["stream", "idx"] });
      store.createIndex("pending", "pending");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = undefined;
      reject(request.error);
    };
  });
  return opening;
}

async function run(mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("rounds", mode);
    const request = work(tx.objectStore("rounds"));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const saveRounds = (rounds) =>
  run("readwrite", (store) => {
    for (const round of rounds) store.put({ ...round, pending: 1 });
  });

export const allRounds = () => run("readonly", (store) => store.getAll());
export const countPending = () => run("readonly", (store) => store.index("pending").count());
export const pendingRounds = (limit) => run("readonly", (store) => store.index("pending").getAll(1, limit));

// Rounds stay on this computer after they are sent; only the "still to send" mark goes away.
export const markSent = (rounds) =>
  run("readwrite", (store) => {
    for (const { pending, ...round } of rounds) store.put(round);
  });
