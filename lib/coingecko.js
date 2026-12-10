/**
 * Wallet Watchdog — CoinGecko API client (server-side only).
 *
 * Uses the CoinGecko Analyst (Pro) API: base https://pro-api.coingecko.com/api/v3
 * with the `x-cg-pro-api-key` header. The key comes from process.env
 * (Next.js loads the project .env server-side) and is NEVER logged,
 * NEVER sent to the browser, and NEVER committed to git.
 *
 * Core endpoints for the Wallet Watchdog briefs (Analyst+):
 *   - GET /onchain/wallets/{address}/balances
 *   - GET /onchain/wallets/{address}/pnl
 *   - GET /onchain/networks/solana/wallets/{address}/transfers
 *   - GET /onchain/networks/solana/wallets/{address}/trades
 * Attribution: data by CoinGecko — shown everywhere numbers are displayed.
 */

const PRO_BASE_URL = "https://pro-api.coingecko.com/api/v3";
const PUBLIC_BASE_URL = "https://api.coingecko.com/api/v3";

function apiKeyHeaderName(baseUrl) {
  return baseUrl.includes("pro-api") ? "x-cg-pro-api-key" : "x-cg-api-key";
}

export class CoinGeckoClient {
  /**
   * @param {string} apiKey - CoinGecko Analyst API key (server-side only).
   * @param {object} [options]
   * @param {string} [options.baseUrl] - defaults to the Pro API host.
   * @param {number} [options.timeoutMs] - default 30_000.
   */
  constructor(apiKey, options = {}) {
    if (!apiKey) {
      throw new Error("CoinGeckoClient: COINGECKO_API_KEY is missing");
    }
    this.apiKey = apiKey;
    this.baseUrl = options.baseUrl || PRO_BASE_URL;
    this.timeoutMs = options.timeoutMs || 30_000;
  }

  async get(path, params = {}) {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    const res = await fetch(url, {
      headers: {
        accept: "application/json",
        [apiKeyHeaderName(this.baseUrl)]: this.apiKey,
      },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = { raw: text.slice(0, 500) };
    }
    if (!res.ok) {
      const msg =
        (body && (body.error || body.status?.error_message)) ||
        `HTTP ${res.status}`;
      const err = new Error(`CoinGecko ${path} failed: ${msg}`);
      err.status = res.status;
      err.path = path;
      throw err;
    }
    return body;
  }

  /** Liveness check. */
  ping() {
    return this.get("/ping");
  }

  /** Simple price lookup (sanity check, also used for USD valuations). */
  simplePrice(ids, vsCurrencies = "usd") {
    return this.get("/simple/price", { ids, vs_currencies: vsCurrencies });
  }

  // ---- Wallet endpoints (the core of Wallet Watchdog) ----

  /** Token balances held by a wallet. Pass { networks: "solana" } to scope. */
  getWalletBalances(address, params = {}) {
    return this.get(`/onchain/wallets/${address}/balances`, params);
  }

  /** Realized + unrealized PnL of a wallet. Pass { networks: "solana" } to scope. */
  getWalletPnl(address, params = {}) {
    return this.get(`/onchain/wallets/${address}/pnl`, params);
  }

  /** Transfers to/from a wallet on a network (default: solana). */
  getWalletTransfers(address, network = "solana", params = {}) {
    return this.get(
      `/onchain/networks/${network}/wallets/${address}/transfers`,
      params
    );
  }

  /** Trades executed by a wallet on a network (default: solana). */
  getWalletTrades(address, network = "solana", params = {}) {
    return this.get(
      `/onchain/networks/${network}/wallets/${address}/trades`,
      params
    );
  }

  // ---- Discovery helpers (used to find real demo wallets) ----

  /** Top holders of a token on a network (used to seed demo wallets). */
  getTopHolders(network, tokenAddress) {
    return this.get(
      `/onchain/networks/${network}/tokens/${tokenAddress}/top_holders`
    );
  }
}

/** Build a client from the environment. Throws if the key is absent. */
export function clientFromEnv(options = {}) {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    throw new Error(
      "COINGECKO_API_KEY is not set — copy .env.example to .env and add the CoinGecko Analyst key"
    );
  }
  return new CoinGeckoClient(key, options);
}

export { PRO_BASE_URL, PUBLIC_BASE_URL };
