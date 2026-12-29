(() => {
  if (globalThis.__aviatorCollector) return;
  globalThis.__aviatorCollector = true;

  const { readHistory, readBetting } = globalThis.AviatorRead;
  let watched = null;
  let betting = null;
  let lastKey = "";
  let lastSent = 0;

  function send(message) {
    try {
      chrome.runtime.sendMessage(message).catch(() => {});
    } catch {
      observer.disconnect();
      clearInterval(timer);
    }
  }

  function check() {
    const history = readHistory(document);
    if (history && history.node !== watched) {
      watched = history.node;
      observer.disconnect();
      observer.observe(watched, { childList: true, subtree: true, characterData: true });
      for (const selector of ["app-total-win-widget", "app-active-players-widget"]) {
        const el = document.querySelector(selector);
        if (el) observer.observe(el, { childList: true, subtree: true, characterData: true });
      }
    }
    if (history?.values.length) {
      const key = history.values.join();
      const changed = key !== lastKey;
      if (changed || Date.now() - lastSent > 20_000) {
        send({ type: "history", values: history.values, betting: changed && lastKey ? betting : null, at: Date.now() });
        lastSent = Date.now();
      }
      if (changed) betting = null;
      lastKey = key;
    }
    betting = readBetting(document) ?? betting;
  }

  const observer = new MutationObserver(check);
  const timer = setInterval(() => {
    if (watched && !watched.isConnected) watched = null;
    check();
    const frames = [...document.querySelectorAll("iframe[src^='https://']")].map((f) => new URL(f.src).origin);
    if (frames.length) send({ type: "frames", origins: [...new Set(frames)] });
  }, 3000);
  check();
})();
