/**
 * Stub test for lib/coingecko.js — verifies the client calls the exact
 * documented CoinGecko paths with the right header and parses responses.
 *
 * Why a stub: this VM's egress proxy blocks all keyed CoinGecko requests
 * (sentinel-policy, rule GET /api/v3), so live calls can't run here today.
 * The stub proves the wiring (paths, headers, parsing); live verification
 * happens from the Vercel deployment (no such proxy).
 */
import http from "node:http";
import { CoinGeckoClient } from "../lib/coingecko.js";

const seen = [];
const server = http.createServer((req, res) => {
  // Note: stub base URL has no "pro-api", so the client sends x-cg-api-key.
  seen.push({ method: req.method, path: req.url, keyHeader: req.headers["x-cg-api-key"] ?? req.headers["x-cg-pro-api-key"] });
  const body = { data: [{ id: "stub", note: "ok" }], meta: { stub: true } };
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

const client = new CoinGeckoClient("STUBKEY", { baseUrl: `http://127.0.0.1:${port}/api/v3` });
const ADDR = "So11111111111111111111111111111111111111112";

const balances = await client.getWalletBalances(ADDR);
const pnl = await client.getWalletPnl(ADDR);
const transfers = await client.getWalletTransfers(ADDR, "solana");
const trades = await client.getWalletTrades(ADDR, "solana");

const expected = [
  `/api/v3/onchain/wallets/${ADDR}/balances`,
  `/api/v3/onchain/wallets/${ADDR}/pnl`,
  `/api/v3/onchain/networks/solana/wallets/${ADDR}/transfers`,
  `/api/v3/onchain/networks/solana/wallets/${ADDR}/trades`,
];
let ok = true;
expected.forEach((p, i) => {
  const got = seen[i];
  const match = got && got.method === "GET" && got.path === p && got.keyHeader === "STUBKEY";
  console.log(match ? "OK  " : "FAIL", p, match ? "" : `(got ${JSON.stringify(got)})`);
  if (!match) ok = false;
});
for (const [name, v] of [["balances", balances], ["pnl", pnl], ["transfers", transfers], ["trades", trades]]) {
  const parsed = Array.isArray(v?.data) && v.data[0]?.note === "ok";
  console.log(parsed ? "OK  " : "FAIL", `parsed ${name}`);
  if (!parsed) ok = false;
}
server.close();
console.log(ok ? "STUB TEST: ALL PASS" : "STUB TEST: FAILURES");
process.exit(ok ? 0 : 1);
