(() => {
  if (globalThis.__aviatorCollector) return;
  globalThis.__aviatorCollector = true;

  const { readHistory, readTable, readTopBets, readRains, readDisconnect } = globalThis.AviatorRead;
  const { createRecorder, createRainWatcher, summarize } = globalThis.AviatorRecord;

  const CHECK_EVERY = 200;
  const SETTLE = 1200; // the last cash-outs reach the screen just after the crash
  const HEARTBEAT = 20_000;
  const MIN_HISTORY = 5;

  const guess = !location.hostname.endsWith("888bets.co.mz");
  const recorder = createRecorder();
  const watchRains = createRainWatcher((rain) => send({ type: "rain", rain }));
  const outbox = [];
  let sending = false;
  let watching = false;
  let lastCheck = 0;
  let lastSent = 0;
  let lastKey = "";
  let lastNotice = "";
  let closing = null;
  let trailing = null;

  async function send(message) {
    outbox.push(message);
    lastSent = Date.now();
    if (sending) return;
    sending = true;
    try {
      while (outbox.length) {
        const reply = await chrome.runtime.sendMessage(outbox[0]);
        if (!reply?.ok) break;
        outbox.shift();
      }
    } catch {
      if (!chrome.runtime?.id) stop();
    } finally {
      sending = false;
    }
  }

  function notice(message) {
    const key = JSON.stringify(message);
    if (key !== lastNotice) send(message);
    lastNotice = key;
  }

  function closeRound() {
    if (!closing) return;
    clearTimeout(closing.timer);
    const { values, round, topBets } = closing;
    closing = null;
    send({ type: "history", values, at: round.crashedAt, round: { ...summarize(round), topBets } });
  }

  function check() {
    clearTimeout(trailing);
    trailing = null;
    const at = (lastCheck = Date.now());
    watchRains(readRains(document), at);
    const values = readHistory(document, { guess });
    if (values.length < MIN_HISTORY) return false;

    const table = readTable(document);
    const key = values.join();
    if (key === lastKey) {
      recorder.observe(table, at);
      if (closing && at - closing.round.crashedAt > SETTLE) closeRound();
      return true;
    }
    closeRound();
    if (lastKey) {
      recorder.observe(table, at);
      closing = { values, round: recorder.crash(at), topBets: readTopBets(document), timer: setTimeout(closeRound, SETTLE) };
    } else {
      recorder.observe(table, at);
      send({ type: "history", values, at, round: null });
    }
    lastKey = key;
    return true;
  }

  function onChange() {
    if (Date.now() - lastCheck >= CHECK_EVERY) check();
    else trailing ??= setTimeout(check, CHECK_EVERY);
  }

  const observer = new MutationObserver(onChange);

  function tick() {
    const found = check();
    if (found && !watching) {
      watching = true;
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
    const reason = readDisconnect(document);
    if (reason) return notice({ type: "disconnected", reason });
    if (found) {
      lastNotice = "";
      if (Date.now() - lastSent > HEARTBEAT && !closing) {
        send({ type: "history", values: readHistory(document, { guess }), at: Date.now(), round: null });
      }
      return;
    }
    const origins = [...document.querySelectorAll("iframe[src^='https://']")].map((frame) => new URL(frame.src).origin);
    if (origins.length) notice({ type: "frames", origins: [...new Set(origins)].sort() });
  }

  function stop() {
    observer.disconnect();
    clearInterval(timer);
    clearTimeout(trailing);
  }

  const timer = setInterval(tick, 2000);
  tick();
})();
