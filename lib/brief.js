/**
 * Wallet Watchdog — brief facts: summarize raw CoinGecko wallet data into a
 * fixed, grounded facts object, and detect changes between two snapshots.
 *
 * Every number in the facts comes from a CoinGecko tool call — the memo
 * writer (LLM or template) is only allowed to restate these numbers, never
 * to invent its own. Parsing is defensive: CoinGecko returns money as
 * strings, prices can be null (unpriceable token), and the pnl /
 * transfers / trades payloads have several documented shape variants, so
 * every accessor tries the known paths and falls back to null.
 */

function num(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}

function str(v) {
  return v === null || v === undefined ? null : String(v);
}

/** First non-null value among candidate keys of an object. */
function pick(obj, keys) {
  if (!obj || typeof obj !== "object") return null;
  for (const k of keys) {
    if (obj[k] !== null && obj[k] !== undefined) return obj[k];
  }
  return null;
}

/**
 * Find an array payload under any of the given dot-paths, e.g.
 * "data.attributes.balances", "data", "data.attributes.pnl".
 */
function findArray(payload, paths) {
  for (const p of paths) {
    let cur = payload;
    for (const seg of p.split(".")) {
      cur = cur && typeof cur === "object" ? cur[seg] : undefined;
    }
    if (Array.isArray(cur)) return cur;
  }
  return [];
}

function attributesOf(payload) {
  return payload?.data?.attributes ?? payload?.data ?? payload ?? {};
}

/** CoinGecko onchain items are JSON:API shaped: { id, type, attributes: {...} }. */
function unwrap(item) {
  if (!item || typeof item !== "object") return {};
  return { ...item, ...(item.attributes ?? {}) };
}
function holdingBalance(h) {
  const b = num(h.balance);
  if (b !== null) return b;
  const raw = num(h.balance_raw);
  const dec = num(h.decimals);
  if (raw !== null && dec !== null) return raw / Math.pow(10, dec);
  return null;
}

/**
 * Summarize the four endpoint payloads into one facts object.
 * @param {string} address
 * @param {object} walletData - output of fetchWalletData()
 * @returns {object} facts (see README: every number traced to CoinGecko)
 */
export function summarizeWallet(address, walletData) {
  const generatedAt = walletData?.generatedAt ?? new Date().toISOString();
  const missing = Object.keys(walletData?.errors ?? {});
  const d = walletData?.data ?? {};

  // ---- balances ----
  const balAttrs = attributesOf(d.balances);
  const rawHoldings = findArray(d.balances, [
    "data.attributes.balances",
    "data.balances",
    "balances",
    "data",
  ]);
  const holdings = rawHoldings
    .map((h) => ({
      symbol: str(pick(h, ["symbol"])) ?? "?",
      name: str(pick(h, ["name"])) ?? "",
      mint: str(pick(h, ["address", "token_address", "mint"])) ?? "",
      tokenType: str(pick(h, ["token_type"])) ?? "",
      balance: holdingBalance(h),
      priceUsd: num(pick(h, ["price_usd"])),
      valueUsd: num(pick(h, ["value_usd"])),
      change24h: num(pick(h, ["h24_price_change_percentage", "price_change_percentage_24h"])),
      reserveUsd: num(pick(h, ["total_reserve_in_usd"])),
    }))
    .filter((h) => h.mint || h.symbol !== "?");
  holdings.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));

  // Price lookup (mint → USD) so transfers (which carry amount but no
  // USD value) can be valued from the holdings priced in the same scan.
  const priceByMint = new Map();
  const priceBySymbol = new Map();
  for (const h of holdings) {
    if (h.priceUsd === null) continue;
    if (h.mint) priceByMint.set(h.mint, h.priceUsd);
    if (h.symbol && h.symbol !== "?" && !priceBySymbol.has(h.symbol)) {
      priceBySymbol.set(h.symbol, h.priceUsd);
    }
  }
  const priceFor = (mint, symbol) =>
    (mint && priceByMint.get(mint)) ??
    (symbol && priceBySymbol.get(symbol)) ??
    null;

  const totalValueUsd =
    num(pick(balAttrs, ["total_value_usd"])) ??
    holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
  const holdingsCount =
    num(pick(balAttrs, ["total_holdings"])) ?? holdings.length;
  const unpriceable = holdings.filter((h) => h.valueUsd === null);
  const topHoldings = holdings.slice(0, 5).map((h) => ({
    ...h,
    sharePct:
      totalValueUsd && h.valueUsd !== null
        ? +(100 * (h.valueUsd / totalValueUsd)).toFixed(1)
        : null,
  }));
  const biggestMover = holdings
    .filter((h) => h.change24h !== null && h.valueUsd !== null)
    .sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h))[0] ?? null;

  // ---- pnl ----
  // Shape: { data: { attributes: { total_realized_pnl_usd,
  // total_unrealized_pnl_usd, token_stats: [{ symbol?, token_address?,
  // realized_pnl_usd, unrealized_pnl_usd }] } } }
  const pnlAttrs = attributesOf(d.pnl);
  const pnlRows = findArray(d.pnl, [
    "data.attributes.token_stats",
    "data.attributes.pnl",
    "data.token_stats",
    "data.pnl",
    "data",
  ]).map((r) => ({
    symbol: str(pick(r, ["symbol", "token_symbol"])) ?? "?",
    mint: str(pick(r, ["address", "token_address", "mint"])) ?? "",
    realizedUsd: num(pick(r, ["realized_pnl_usd", "realized_pnl"])),
    unrealizedUsd: num(pick(r, ["unrealized_pnl_usd", "unrealized_pnl"])),
  }));
  const realizedUsd =
    num(pick(pnlAttrs, ["total_realized_pnl_usd"])) ??
    pnlRows.reduce((s, r) => s + (r.realizedUsd ?? 0), 0);
  const unrealizedUsd =
    num(pick(pnlAttrs, ["total_unrealized_pnl_usd"])) ??
    pnlRows.reduce((s, r) => s + (r.unrealizedUsd ?? 0), 0);
  const pnlByToken = pnlRows
    .map((r) => ({
      ...r,
      totalUsd: (r.realizedUsd ?? 0) + (r.unrealizedUsd ?? 0),
    }))
    .sort((a, b) => b.totalUsd - a.totalUsd);
  const bestPnl = pnlByToken[0] ?? null;
  const worstPnl = pnlByToken.length
    ? pnlByToken[pnlByToken.length - 1]
    : null;

  // ---- transfers ----
  // Shape: { data: [{ id, type, attributes: { block_number, tx_hash,
  // direction ("in"/"out"), token_address, amount_raw, amount,
  // block_timestamp, from_address, to_address, name, symbol, decimals } }],
  // meta: {...} } — transfers carry amount but NO usd value, so value is
  // derived from the holdings price map when the token is priced.
  const transferRows = findArray(d.transfers, [
    "data.attributes.transfers",
    "data.transfers",
    "data",
  ]).map((raw) => {
    const t = unwrap(raw);
    const dirRaw = str(pick(t, ["direction", "type"])) ?? "";
    const from = str(pick(t, ["from_address", "from"])) ?? "";
    const to = str(pick(t, ["to_address", "to"])) ?? "";
    const mint = str(pick(t, ["token_address", "address", "mint"])) ?? "";
    const symbol = str(pick(t, ["symbol", "token_symbol"])) ?? "?";
    const amount = num(pick(t, ["amount", "quantity"]));
    const price = priceFor(mint, symbol);
    const valueUsd =
      num(pick(t, ["value_usd", "value", "amount_usd"])) ??
      (amount !== null && price !== null ? amount * price : null);
    let direction =
      /out/i.test(dirRaw) || /send/i.test(dirRaw)
        ? "out"
        : /in/i.test(dirRaw) || /receive/i.test(dirRaw)
          ? "in"
          : null;
    if (!direction && address) {
      if (to === address) direction = "in";
      else if (from === address) direction = "out";
    }
    return {
      symbol,
      mint,
      from,
      to,
      amount,
      valueUsd,
      at:
        str(
          pick(t, [
            "timestamp",
            "time",
            "block_timestamp",
            "created_at",
            "date",
          ])
        ) ?? null,
      direction,
    };
  });
  const valuedTransfers = transferRows.filter((t) => t.valueUsd !== null);
  const largestIn =
    valuedTransfers
      .filter((t) => t.direction === "in")
      .sort((a, b) => b.valueUsd - a.valueUsd)[0] ?? null;
  const largestOut =
    valuedTransfers
      .filter((t) => t.direction === "out")
      .sort((a, b) => b.valueUsd - a.valueUsd)[0] ?? null;
  const inValueUsd = transferRows
    .filter((t) => t.direction === "in")
    .reduce((s, t) => s + (t.valueUsd ?? 0), 0);
  const outValueUsd = transferRows
    .filter((t) => t.direction === "out")
    .reduce((s, t) => s + (t.valueUsd ?? 0), 0);

  // ---- trades ----
  // Shape: { data: [{ id, type, attributes: { side, token, amount,
  // value_usd, timestamp, dex, ... } }], meta: {...} } — empty array when
  // the wallet has no trades in range.
  const tradeRows = findArray(d.trades, [
    "data.attributes.trades",
    "data.trades",
    "data",
  ]).map((raw) => {
    const t = unwrap(raw);
    const sideRaw = str(pick(t, ["side", "type", "trade_type"])) ?? "";
    return {
      symbol: str(pick(t, ["symbol", "token_symbol"])) ?? "?",
      mint: str(pick(t, ["address", "token_address", "mint"])) ?? "",
      side: /sell/i.test(sideRaw)
        ? "sell"
        : /buy/i.test(sideRaw)
          ? "buy"
          : null,
      amount: num(pick(t, ["amount", "quantity", "token_amount"])),
      valueUsd: num(
        pick(t, ["value_usd", "volume_usd", "value", "amount_usd"])
      ),
      at:
        str(
          pick(t, [
            "timestamp",
            "time",
            "block_timestamp",
            "created_at",
            "date",
          ])
        ) ?? null,
      dex: str(pick(t, ["dex", "exchange", "pool"])) ?? null,
    };
  });
  const tradeVolumeUsd = tradeRows.reduce((s, t) => s + (t.valueUsd ?? 0), 0);
  const largestTrade =
    tradeRows
      .filter((t) => t.valueUsd !== null)
      .sort((a, b) => b.valueUsd - a.valueUsd)[0] ?? null;

  // ---- flags (rule-based, numbers only from the facts above) ----
  const flags = [];
  if (largestOut && totalValueUsd && largestOut.valueUsd > 0.1 * totalValueUsd) {
    flags.push({
      type: "large-outflow",
      severity: "high",
      text: `Large outflow: ${largestOut.valueUsd.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })} of ${largestOut.symbol} left the wallet`,
      usd: largestOut.valueUsd,
    });
  }
  if (unpriceable.length > 0) {
    flags.push({
      type: "unpriceable",
      severity: "low",
      text: `${unpriceable.length} holding${unpriceable.length > 1 ? "s" : ""} could not be priced by CoinGecko (${unpriceable.slice(0, 3).map((h) => h.symbol).join(", ")}${unpriceable.length > 3 ? ", …" : ""}) — value unknown`,
      usd: null,
    });
  }
  if (topHoldings[0]?.sharePct !== null && topHoldings[0]?.sharePct > 50) {
    flags.push({
      type: "concentration",
      severity: "medium",
      text: `${topHoldings[0].symbol} is ${topHoldings[0].sharePct}% of the portfolio — highly concentrated`,
      usd: topHoldings[0].valueUsd,
    });
  }
  if (missing.length > 0) {
    flags.push({
      type: "missing-data",
      severity: "medium",
      text: `Could not load: ${missing.join(", ")} — this brief is partial`,
      usd: null,
    });
  }

  return {
    address,
    generatedAt,
    attribution: "Data by CoinGecko",
    totals: {
      totalValueUsd,
      holdingsCount,
      unpriceableCount: unpriceable.length,
    },
    topHoldings,
    biggestMover,
    pnl: {
      realizedUsd,
      unrealizedUsd,
      totalUsd: realizedUsd + unrealizedUsd,
      perToken: pnlByToken.slice(0, 5),
      best: bestPnl,
      worst: worstPnl,
    },
    transfers: {
      count: transferRows.length,
      inCount: transferRows.filter((t) => t.direction === "in").length,
      outCount: transferRows.filter((t) => t.direction === "out").length,
      inValueUsd,
      outValueUsd,
      largestIn,
      largestOut,
    },
    trades: {
      count: tradeRows.length,
      buys: tradeRows.filter((t) => t.side === "buy").length,
      sells: tradeRows.filter((t) => t.side === "sell").length,
      volumeUsd: tradeVolumeUsd,
      largest: largestTrade,
    },
    flags,
    missing,
    crossCheck: walletData?.crossCheck ?? null,
  };
}

/**
 * Detect changes between two facts snapshots (previous → current).
 * Returns an array of { type, text, usd } — all numbers from the facts.
 */
export function detectChanges(prev, next) {
  if (!prev) return [];
  const changes = [];
  const money = (v) =>
    v === null || v === undefined
      ? "?"
      : v.toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
          maximumFractionDigits: 0,
        });

  const prevValue = prev.totals?.totalValueUsd ?? 0;
  const nextValue = next.totals?.totalValueUsd ?? 0;
  const delta = nextValue - prevValue;
  if (prevValue && Math.abs(delta) > 0.01 * prevValue) {
    const pct = ((delta / prevValue) * 100).toFixed(1);
    changes.push({
      type: "value-change",
      text: `Portfolio value ${delta >= 0 ? "rose" : "fell"} ${money(Math.abs(delta))} (${delta >= 0 ? "+" : ""}${pct}%) since the last brief`,
      usd: delta,
    });
  }

  const prevSymbols = new Set(
    (prev.topHoldings ?? []).map((h) => h.symbol)
  );
  const prevAll = new Set(prev._allSymbols ?? []);
  const nextSymbols = new Set((next.topHoldings ?? []).map((h) => h.symbol));
  for (const s of nextSymbols) {
    if (!prevSymbols.has(s) && !prevAll.has(s)) {
      changes.push({
        type: "new-token",
        text: `New token in the top holdings: ${s}`,
        usd: null,
      });
    }
  }
  for (const s of prevSymbols) {
    if (!nextSymbols.has(s)) {
      changes.push({
        type: "token-left",
        text: `${s} dropped out of the top holdings`,
        usd: null,
      });
    }
  }

  const prevPnl = prev.pnl?.totalUsd ?? 0;
  const nextPnl = next.pnl?.totalUsd ?? 0;
  if (Math.abs(nextPnl - prevPnl) > 1) {
    changes.push({
      type: "pnl-change",
      text: `Total PnL moved from ${money(prevPnl)} to ${money(nextPnl)}`,
      usd: nextPnl - prevPnl,
    });
  }

  if ((next.trades?.count ?? 0) > (prev.trades?.count ?? 0)) {
    changes.push({
      type: "new-trades",
      text: `${(next.trades.count ?? 0) - (prev.trades.count ?? 0)} new trade(s) since the last brief`,
      usd: null,
    });
  }

  return changes;
}
