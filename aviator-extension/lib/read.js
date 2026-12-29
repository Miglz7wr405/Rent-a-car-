globalThis.AviatorRead = (() => {
  const MULTIPLIER = /^(\d{1,3}(?:[ ,]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*x$/i;

  function parseMultiplier(text) {
    const match = MULTIPLIER.exec(String(text).replace(/\u00a0/g, " ").trim());
    if (!match) return null;
    const value = Number(`${match[1].replace(/[ ,]/g, "")}.${match[2] ?? "0"}`);
    return value >= 1 ? value : null;
  }

  function parseBets(text) {
    const match = /^([\d., ]+)\/([\d., ]+)$/.exec(String(text).replace(/\u00a0/g, " ").trim());
    if (!match) return null;
    const [open, total] = [match[1], match[2]].map((n) => Number(n.replace(/\D/g, "")));
    return { open, total };
  }

  function parseCount(text) {
    const digits = String(text ?? "").replace(/\D/g, "");
    return digits ? Number(digits) : null;
  }

  const readItems = (elements) => elements.map((el) => parseMultiplier(el.textContent)).filter((v) => v !== null);

  function findByShape(doc) {
    const leaves = [...doc.querySelectorAll("div,span,a,li,button")].filter(
      (el) => el.childElementCount === 0 && el.textContent.length < 16 && parseMultiplier(el.textContent) !== null
    );
    const groups = new Map();
    for (const leaf of leaves) {
      for (let node = leaf.parentElement, up = 0; node && up < 3; node = node.parentElement, up++) {
        groups.set(node, [...(groups.get(node) ?? []), leaf]);
      }
    }
    let best = null;
    for (const [node, items] of groups) {
      const inner = items.reduce((sum, el) => sum + el.textContent.trim().length, 0);
      const outer = node.textContent.replace(/\s+/g, "").length;
      if (items.length < 8 || inner / outer < 0.9) continue;
      if (!best || items.length > best.items.length) best = { node, items };
    }
    return best;
  }

  // Newest round first, which is the order the game itself keeps.
  function readHistory(doc) {
    const blocks = [...doc.querySelectorAll(".payouts-block")]
      .map((node) => ({ node, values: readItems([...node.querySelectorAll(".payout")]) }))
      .sort((a, b) => b.values.length - a.values.length);
    if (blocks[0]?.values.length) return blocks[0];
    const guess = findByShape(doc);
    return guess ? { node: guess.node, values: readItems(guess.items) } : null;
  }

  function readBetting(doc) {
    const bets = parseBets(doc.querySelector("app-total-win-widget .bets-count")?.textContent ?? "");
    // Before take-off every bet is still open; once they differ the flight has begun and the numbers leak the result.
    if (!bets || bets.total === 0 || bets.open !== bets.total) return null;
    return {
      bets: bets.total,
      players: parseCount(doc.querySelector("app-active-players-widget .player-count")?.textContent)
    };
  }

  return { parseMultiplier, parseBets, readHistory, readBetting };
})();
