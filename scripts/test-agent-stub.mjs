/**
 * Stub test for the Wallet Watchdog agent core — runs the whole pipeline
 * (fetchWalletData → summarizeWallet → writeMemo → detectChanges) against
 * a local stub server that returns fixture payloads in the documented
 * CoinGecko response shapes. No live CoinGecko/RPC/Dahl calls are made:
 * the VM's egress proxy blocks keyed CoinGecko requests and Solana RPC
 * POSTs, and Dahl chat completions are currently rate-limited (HTTP 429),
 * so the memo writer is expected to use the deterministic template here.
 *
 * Run: node scripts/test-agent-stub.mjs
 */
import http from "node:http";

const ADDR = "u6PJ8DtQuPFnfmwHbGFULQ4u4EgjDiyYKjVEsynXq2w";

const fixtures = {
  balances: {
    data: {
      id: ADDR,
      type: "wallet",
      attributes: {
        wallet_address: ADDR,
        total_value_usd: "26740.13",
        total_holdings: 4,
        networks: [
          { network: "solana", value_usd: "26740.13", holdings: 4 },
        ],
        balances: [
          {
            network: "solana",
            address: "So11111111111111111111111111111111111111112",
            token_type: "native",
            name: "Wrapped SOL",
            symbol: "SOL",
            decimals: 9,
            coingecko_coin_id: "solana",
            balance_raw: "120500000000",
            balance: "120.5",
            price_usd: "180.25",
            value_usd: "21720.13",
            h24_price_change_percentage: "2.4",
            total_reserve_in_usd: "450000000",
          },
          {
            network: "solana",
            address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
            token_type: "spl",
            name: "USD Coin",
            symbol: "USDC",
            decimals: 6,
            coingecko_coin_id: "usd-coin",
            balance_raw: "5000000000",
            balance: "5000",
            price_usd: "1",
            value_usd: "5000",
            h24_price_change_percentage: "0.0",
            total_reserve_in_usd: "9000000000",
          },
          {
            network: "solana",
            address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
            token_type: "spl",
            name: "Bonk",
            symbol: "BONK",
            decimals: 5,
            coingecko_coin_id: "bonk",
            balance_raw: "100000000000",
            balance: "1000000",
            price_usd: "0.00002",
            value_usd: "20",
            h24_price_change_percentage: "-5.1",
            total_reserve_in_usd: "120000000",
          },
          {
            network: "solana",
            address: "MYSTERY111111111111111111111111111111111111",
            token_type: "spl",
            name: "Mystery Token",
            symbol: "MYST",
            decimals: 6,
            coingecko_coin_id: null,
            balance_raw: "999000000",
            balance: "999",
            price_usd: null,
            value_usd: null,
            h24_price_change_percentage: null,
            total_reserve_in_usd: null,
          },
        ],
      },
    },
  },
  pnl: {
    data: {
      attributes: {
        pnl: [
          { symbol: "SOL", realized_pnl_usd: "150.25", unrealized_pnl_usd: "1200.00" },
          { symbol: "BONK", realized_pnl_usd: "-25.50", unrealized_pnl_usd: "5.00" },
        ],
      },
    },
  },
  transfers: {
    data: [
      { direction: "in", symbol: "USDC", value_usd: "5000", from_address: "SomeOtherWallet11111111111111111111111111", to_address: ADDR, timestamp: "2026-12-10T10:00:00Z" },
      { direction: "out", symbol: "SOL", value_usd: "3000", from_address: ADDR, to_address: "SomeOtherWallet22222222222222222222222222", timestamp: "2026-12-10T12:00:00Z" },
    ],
  },
  trades: {
    data: [
      { side: "buy", symbol: "SOL", value_usd: "1000", timestamp: "2026-12-10T09:00:00Z", dex: "jupiter" },
      { side: "sell", symbol: "BONK", value_usd: "50", timestamp: "2026-12-10T09:30:00Z", dex: "raydium" },
      { side: "buy", symbol: "USDC", value_usd: "2000", timestamp: "2026-12-10T11:00:00Z", dex: "jupiter" },
    ],
  },
};

const server = http.createServer((req, res) => {
  const send = (obj) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(obj));
  };
  if (req.method === "POST") {
    // Solana JSON-RPC stub: getBalance → 120.5 SOL.
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const parsed = JSON.parse(body || "{}");
      send({ jsonrpc: "2.0", id: parsed.id ?? 1, result: { value: 120500000000 } });
    });
    return;
  }
  const url = req.url || "";
  if (url.includes("/balances")) return send(fixtures.balances);
  if (url.includes("/pnl")) return send(fixtures.pnl);
  if (url.includes("/transfers")) return send(fixtures.transfers);
  if (url.includes("/trades")) return send(fixtures.trades);
  res.writeHead(404);
  res.end("{}");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

process.env.COINGECKO_API_KEY = "STUBKEY";
process.env.COINGECKO_BASE_URL = `http://127.0.0.1:${port}/api/v3`;
process.env.SOLANA_RPC_URL = `http://127.0.0.1:${port}`;
delete process.env.DAHL_API_KEY; // force the template memo writer

const { fetchWalletData } = await import("../lib/walletData.js");
const { summarizeWallet, detectChanges } = await import("../lib/brief.js");
const { writeMemo, writeTemplateMemo } = await import("../lib/memo.js");

let ok = true;
const check = (label, cond, extra = "") => {
  console.log(cond ? "OK  " : "FAIL", label, cond ? "" : extra);
  if (!cond) ok = false;
};
const approx = (a, b, eps = 0.01) => Math.abs(a - b) < eps;

const walletData = await fetchWalletData(ADDR);
check("wallet fetch: no endpoint errors", Object.keys(walletData.errors).length === 0, JSON.stringify(walletData.errors));
check("solana RPC cross-check: 120.5 SOL", walletData.crossCheck?.sol === 120.5, JSON.stringify(walletData.crossCheck));

const facts = summarizeWallet(ADDR, walletData);
check("totals: $26,740.13", approx(facts.totals.totalValueUsd, 26740.13), String(facts.totals.totalValueUsd));
check("holdings: 4", facts.totals.holdingsCount === 4);
check("unpriceable: 1 (MYST)", facts.totals.unpriceableCount === 1);
check("top holding: SOL ~81.2%", facts.topHoldings[0]?.symbol === "SOL" && approx(facts.topHoldings[0].sharePct, 81.2, 0.2), JSON.stringify(facts.topHoldings[0]));
check("biggest mover: BONK -5.1%", facts.biggestMover?.symbol === "BONK" && approx(facts.biggestMover.change24h, -5.1));
check("pnl total: $1,329.75", approx(facts.pnl.totalUsd, 1329.75), String(facts.pnl.totalUsd));
check("pnl best: SOL", facts.pnl.best?.symbol === "SOL");
check("transfers: largest out $3,000 SOL", facts.transfers.largestOut?.valueUsd === 3000 && facts.transfers.largestOut?.symbol === "SOL");
check("transfers: largest in $5,000 USDC", facts.transfers.largestIn?.valueUsd === 5000);
check("trades: volume $3,050, 2 buys 1 sell", approx(facts.trades.volumeUsd, 3050) && facts.trades.buys === 2 && facts.trades.sells === 1);
check("flags: large-outflow present", facts.flags.some((f) => f.type === "large-outflow"));
check("flags: unpriceable present", facts.flags.some((f) => f.type === "unpriceable"));

const memo = await writeMemo(facts);
check("memo writer: template (no Dahl key)", memo.writer === "template", memo.writer);
const memoText = [memo.headline, ...memo.bullets].join(" ");
check("memo mentions $26,740", memoText.includes("26,740"));
check("memo mentions SOL", memoText.includes("SOL"));
check("memo mentions PnL $1,330", memoText.includes("1,330") || memoText.includes("1,329"));
check("template memo is a pure function (same output twice)", JSON.stringify(writeTemplateMemo(facts)) === JSON.stringify(writeTemplateMemo(facts)));

// Change detection: previous snapshot with a smaller portfolio, no BONK, 1 trade.
const prev = JSON.parse(JSON.stringify(facts));
prev.totals.totalValueUsd = 20000;
prev.topHoldings = facts.topHoldings.filter((h) => h.symbol !== "BONK");
prev.trades = { ...facts.trades, count: 1 };
prev.pnl = { ...facts.pnl, totalUsd: 500 };
const changes = detectChanges(prev, facts);
check("changes: value-change found", changes.some((c) => c.type === "value-change"), JSON.stringify(changes));
check("changes: new-token BONK found", changes.some((c) => c.type === "new-token" && /BONK/.test(c.text)), JSON.stringify(changes));
check("changes: pnl-change found", changes.some((c) => c.type === "pnl-change"));
check("changes: new-trades found", changes.some((c) => c.type === "new-trades"));

server.close();
console.log(ok ? "AGENT STUB TEST: ALL PASS" : "AGENT STUB TEST: FAILURES");
process.exit(ok ? 0 : 1);
