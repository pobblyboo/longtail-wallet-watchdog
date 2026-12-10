import { clientFromEnv } from "./coingecko.js";
import { isValidSolanaAddress, getSolBalance } from "./solana.js";

/**
 * Shared wallet-data fetch for Wallet Watchdog.
 *
 * Pulls the four CoinGecko Analyst wallet endpoints for a Solana wallet
 * (balances + pnl scoped to `networks=solana`, transfers + trades on the
 * solana network) and cross-checks the SOL balance against the public
 * Solana RPC. All CoinGecko calls happen server-side; the API key never
 * leaves the server.
 *
 * An endpoint that fails does not fail the whole fetch — its error is
 * reported under `errors` so the brief writer can say what is missing.
 *
 * Returns:
 *   { address, generatedAt, attribution, data: { balances, pnl, transfers, trades },
 *     crossCheck: { sol, lamports } | { error }, errors: {...} }
 */

export async function fetchWalletData(address) {
  if (!isValidSolanaAddress(address)) {
    throw new Error(
      "Invalid Solana wallet address (expected base58, 32–44 chars)."
    );
  }

  // COINGECKO_BASE_URL / SOLANA_RPC_URL overrides exist for local stub
  // testing (see scripts/test-agent-stub.mjs). In production they are
  // unset and the documented defaults are used.
  const client = clientFromEnv({
    baseUrl: process.env.COINGECKO_BASE_URL || undefined,
  });

  const [balances, pnl, transfers, trades, crossCheck] =
    await Promise.allSettled([
      client.getWalletBalances(address, { networks: "solana" }),
      client.getWalletPnl(address, { networks: "solana" }),
      client.getWalletTransfers(address, "solana"),
      client.getWalletTrades(address, "solana"),
      getSolBalance(address, process.env.SOLANA_RPC_URL || undefined),
    ]);

  const pick = (r) => (r.status === "fulfilled" ? r.value : null);
  const errOf = (r) =>
    r.status === "rejected"
      ? {
          message: r.reason?.message ?? "unknown error",
          status: r.reason?.status ?? null,
        }
      : null;

  const errors = {};
  for (const [key, r] of [
    ["balances", balances],
    ["pnl", pnl],
    ["transfers", transfers],
    ["trades", trades],
  ]) {
    const e = errOf(r);
    if (e) errors[key] = e;
  }

  return {
    address,
    generatedAt: new Date().toISOString(),
    attribution: "Data by CoinGecko",
    data: {
      balances: pick(balances),
      pnl: pick(pnl),
      transfers: pick(transfers),
      trades: pick(trades),
    },
    crossCheck:
      crossCheck.status === "fulfilled"
        ? { sol: crossCheck.value.sol, lamports: crossCheck.value.lamports }
        : { error: crossCheck.reason?.message ?? "RPC unavailable" },
    errors,
  };
}
