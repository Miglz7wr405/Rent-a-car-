// Reads what the game shows on screen. Never clicks, types or touches the page.
globalThis.AviatorRead = (() => {
  const clean = (text) => String(text ?? "").replace(/\u00a0/g, " ").trim();

  function parseNumber(text) {
    const value = clean(text).replace(/[, ]/g, "");
    return /^\d+(\.\d+)?$/.test(value) ? Number(value) : null;
  }

  function parseMultiplier(text) {
    const match = /^([\d, ]+(?:\.\d+)?)\s*x$/i.exec(clean(text));
    const value = match ? parseNumber(match[1]) : null;
    return value !== null && value >= 1 ? value : null;
  }

  const readItems = (elements) => elements.map((el) => parseMultiplier(el.textContent)).filter((v) => v !== null);

  // Fallback for a game version with other class names: the block made almost only of multipliers.
  function findByShape(doc) {
    const groups = new Map();
    for (const leaf of doc.querySelectorAll("div,span,a,li,button")) {
      if (leaf.childElementCount || leaf.textContent.length > 15 || parseMultiplier(leaf.textContent) === null) continue;
      for (let node = leaf.parentElement, up = 0; node && up < 3; node = node.parentElement, up++) {
        if (!groups.has(node)) groups.set(node, []);
        groups.get(node).push(leaf);
      }
    }
    let best = [];
    for (const [node, items] of groups) {
      const inner = items.reduce((sum, el) => sum + clean(el.textContent).length, 0);
      if (items.length >= 8 && items.length > best.length && inner / node.textContent.replace(/\s+/g, "").length > 0.9) {
        best = items;
      }
    }
    return readItems(best);
  }

  // Newest round first, which is the order the game itself keeps.
  function readHistory(doc, { guess = false } = {}) {
    const lists = [...doc.querySelectorAll(".payouts-block")].map((node) => readItems([...node.querySelectorAll(".payout")]));
    const longest = lists.reduce((a, b) => (b.length > a.length ? b : a), []);
    return longest.length || !guess ? longest : findByShape(doc);
  }

  function readTable(doc) {
    const bets = /^([\d, ]+)\/([\d, ]+)$/.exec(clean(doc.querySelector("app-total-win-widget .bets-count")?.textContent));
    if (!bets) return null;
    return {
      open: parseNumber(bets[1]),
      total: parseNumber(bets[2]),
      paid: parseNumber(doc.querySelector("app-total-win-widget .cashout-value")?.textContent) ?? 0,
      players: parseNumber(doc.querySelector("app-active-players-widget .player-count")?.textContent)
    };
  }

  // [amount, cash-out multiplier or null]. Names and photos of other players are left out on purpose.
  function readTopBets(doc) {
    return [...doc.querySelectorAll("app-bets-list-item")]
      .map((row) => [
        parseNumber(row.querySelector("app-bet-amount")?.textContent),
        parseMultiplier(row.querySelector(".bet-list-item-column.x")?.textContent)
      ])
      .filter(([amount]) => amount !== null);
  }

  const leadingNumber = (text) => parseNumber(/^[\d, ]+(?:\.\d+)?/.exec(clean(text))?.[0]);

  // Free bets dropped in the chat ("Chuva"): what each one is worth, how many are left and how many there were.
  // The game has two chats, and the newer one repeats pinned messages. Names and photos of the winners are left out on purpose.
  function readRains(doc) {
    const read = (selector, facts) =>
      [...doc.querySelectorAll(selector)].map((node) => ({ node, open: Boolean(node.querySelector("button:enabled")), ...facts(node) }));
    const rains = [
      ...read(".chat-message-rain:not(.pinnedPanelMessage *)", (node) => {
        const [left, total] = clean(node.querySelector(".chat-message-rain-quantity .amount")?.textContent).split("/").map(parseNumber);
        return { amount: leadingNumber(node.querySelector(".chat-message-rain-description .amount")?.textContent), left, total };
      }),
      ...read(".rain-wrapper", (node) => {
        const places = [...node.querySelectorAll(".claim-block")];
        const left = places.filter((place) => !place.querySelector(".user")).length;
        return { amount: leadingNumber(places[0]?.querySelector(".amount")?.textContent), left, total: places.length };
      })
    ];
    return rains.filter(({ amount, left, total }) => amount !== null && left !== null && total > 0);
  }

  const readDisconnect = (doc) => clean(doc.querySelector("app-disconnect-message .alert")?.textContent).slice(0, 200) || null;

  return { parseNumber, parseMultiplier, readHistory, readTable, readTopBets, readRains, readDisconnect };
})();
