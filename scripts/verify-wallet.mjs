/**
 * Live verification of the CoinGecko Analyst key + wallet endpoints.
 *
 * Reads COINGECKO_API_KEY from ~/workspace/superteam-longtail/.env.
 * NEVER prints the key (only presence + length). Run:
 *   node scripts/verify-wallet.mjs [solana-wallet-address]
 * If no address is given, one is discovered from the top holders of
 * wrapped SOL so the wallet endpoints are tested against a real wallet.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CoinGeckoClient, PRO_BASE_URL, PUBLIC_BASE_URL } from "../lib/coingecko.js";
import { getSolBalance } from "../lib/solana.js";

const ENV_PATH = path.join(os.homedir(), "workspace/superteam-longtail/.env");
const WSOL_MINT = "So11111111111111111111111111111111111111112";

function loadKey() {
  const text = fs.readFileSync(ENV_PATH, "utf8");
  for (const line of text.split("\n")) {
    const m = line.trim().match(/^COINGECKO_API_KEY=(.+)$/);
    if (m) return m[1].trim();
  }
  throw new Error("COINGECKO_API_KEY not found in " + ENV_PATH);
}

const key = loadKey();
console.log("key present:", true, "| length:", key.length);

async function tryClient(baseUrl) {
  const client = new CoinGeckoClient(key, { baseUrl });
  const ping = await client.ping();
  return { client, ping };
}

let client;
let pingResult;
try {
  ({ client, ping: pingResult } = await tryClient(PRO_BASE_URL));
  console.log("host: pro-api.coingecko.com | ping: OK", JSON.stringify(pingResult));
} catch (e) {
  console.log("pro-api host failed:", e.message.slice(0, 160));
  console.log("falling back to api.coingecko.com ...");
  ({ client, ping: pingResult } = await tryClient(PUBLIC_BASE_URL));
  console.log("host: api.coingecko.com | ping: OK", JSON.stringify(pingResult));
}

// Sanity: BTC price.
const price = await client.simplePrice("bitcoin");
console.log("BTC price USD:", price?.bitcoin?.usd ?? "(missing)");

// Discover a real Solana wallet address from wSOL top holders.
let address = process.argv[2];
if (!address) {
  try {
    const holders = await client.getTopHolders("solana", WSOL_MINT);
    const list = holders?.data ?? holders?.attributes?.top_holders ?? holders;
    const first = Array.isArray(list) ? list[0] : null;
    address = first?.address ?? first?.attributes?.address ?? null;
    console.log("top holders of wSOL: found", Array.isArray(list) ? list.length : 0, "entries");
  } catch (e) {
    console.log("top_holders lookup failed:", e.message.slice(0, 160));
  }
}
if (!address) {
  console.log("NO wallet address available — pass one as an argument to test wallet endpoints.");
  process.exit(0);
}
console.log("test wallet:", address);

async function show(label, fn, summarize) {
  try {
    const data = await fn();
    console.log(`--- ${label}: OK`);
    console.log(summarize(data));
  } catch (e) {
    console.log(`--- ${label}: FAILED (${e.status ?? "?"}): ${e.message.slice(0, 200)}`);
  }
}

const trim = (v, n = 300) => {
  const s = JSON.stringify(v) ?? "";
  return s.length > n ? s.slice(0, n) + " …" : s;
};

await show("wallet balances", () => client.getWalletBalances(address, { networks: "solana" }), (d) => {
  const items = d?.data?.attributes?.balances ?? d?.data ?? [];
  return `items: ${Array.isArray(items) ? items.length : "?"} | total_value_usd: ${d?.data?.attributes?.total_value_usd ?? "?"} | sample: ${trim(Array.isArray(items) ? items[0] : d)}`;
});
await show("wallet pnl", () => client.getWalletPnl(address, { networks: "solana" }), (d) => `sample: ${trim(d?.data?.attributes ?? d)}`);
await show("wallet transfers (solana)", () => client.getWalletTransfers(address), (d) => {
  const items = d?.data ?? [];
  return `items: ${Array.isArray(items) ? items.length : "?"} | sample: ${trim(Array.isArray(items) ? items[0] : d)}`;
});
await show("wallet trades (solana)", () => client.getWalletTrades(address), (d) => {
  const items = d?.data ?? [];
  return `items: ${Array.isArray(items) ? items.length : "?"} | sample: ${trim(Array.isArray(items) ? items[0] : d)}`;
});

// Cross-check: SOL balance via public Solana RPC (no key, no wallet).
try {
  const bal = await getSolBalance(address);
  console.log(`--- solana RPC getBalance: OK | ${bal.sol} SOL (${bal.lamports} lamports)`);
} catch (e) {
  console.log("--- solana RPC getBalance: FAILED:", e.message.slice(0, 160));
}
