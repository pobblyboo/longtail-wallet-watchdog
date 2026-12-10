/**
 * Memo writer check — tries the Dahl LLM memo path, reports which writer
 * was used, and never fails the run when the LLM is unavailable.
 *
 * Usage:
 *   DAHL_API_KEY=<key> node scripts/test-memo.mjs   # try the LLM path
 *   node scripts/test-memo.mjs                      # template path only
 *
 * Note (11 Dec 2026): Dahl chat completions returned HTTP 429 (rate
 * limited) on two models, so the template writer is the expected result
 * until the limit resets. The brief is never blocked on the LLM.
 */
import { writeMemo } from "../lib/memo.js";

const facts = {
  address: "u6PJ8DtQuPFnfmwHbGFULQ4u4EgjDiyYKjVEsynXq2w",
  generatedAt: new Date().toISOString(),
  attribution: "Data by CoinGecko",
  totals: { totalValueUsd: 26740.13, holdingsCount: 4, unpriceableCount: 1 },
  topHoldings: [
    { symbol: "SOL", name: "Wrapped SOL", valueUsd: 21720.13, sharePct: 81.2, balance: 120.5, priceUsd: 180.25, change24h: 2.4 },
    { symbol: "USDC", name: "USD Coin", valueUsd: 5000, sharePct: 18.7, balance: 5000, priceUsd: 1, change24h: 0 },
    { symbol: "BONK", name: "Bonk", valueUsd: 20, sharePct: 0.1, balance: 1000000, priceUsd: 0.00002, change24h: -5.1 },
  ],
  biggestMover: { symbol: "BONK", valueUsd: 20, change24h: -5.1 },
  pnl: {
    realizedUsd: 124.75,
    unrealizedUsd: 1205,
    totalUsd: 1329.75,
    perToken: [],
    best: { symbol: "SOL", totalUsd: 1350.25 },
    worst: { symbol: "BONK", totalUsd: -20.5 },
  },
  transfers: {
    count: 2,
    inCount: 1,
    outCount: 1,
    inValueUsd: 5000,
    outValueUsd: 3000,
    largestIn: { symbol: "USDC", valueUsd: 5000 },
    largestOut: { symbol: "SOL", valueUsd: 3000 },
  },
  trades: { count: 3, buys: 2, sells: 1, volumeUsd: 3050, largest: { symbol: "USDC", side: "buy", valueUsd: 2000 } },
  flags: [{ type: "large-outflow", severity: "high", text: "Large outflow: $3,000 of SOL left the wallet", usd: 3000 }],
  missing: [],
};

const memo = await writeMemo(facts);
console.log("writer:", memo.writer);
console.log("headline:", memo.headline);
for (const b of memo.bullets) console.log(" -", b);
if (memo.watch.length) console.log("watch:", memo.watch.join(" | "));
console.log(
  memo.writer === "llm"
    ? "MEMO CHECK: LLM memo generated"
    : "MEMO CHECK: template memo used (LLM unavailable or no DAHL_API_KEY — this is the designed fallback)"
);
