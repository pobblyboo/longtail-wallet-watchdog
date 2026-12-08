import { NextResponse } from "next/server";
import { clientFromEnv } from "@/lib/coingecko";
import { isValidSolanaAddress } from "@/lib/solana";

/**
 * GET /api/wallet/[address]
 *
 * Fetches the four CoinGecko Analyst wallet endpoints for a Solana wallet
 * and returns them as one JSON payload — the raw material every Watchdog
 * brief is written from. All CoinGecko calls happen server-side; the API
 * key never leaves the server.
 *
 * Response shape:
 *   { address, generatedAt, attribution, data: { balances, pnl, transfers, trades }, errors: {...} }
 * An endpoint that fails does not fail the whole response — its error is
 * reported under `errors` so the brief writer can say what is missing.
 */
export async function GET(_request, { params }) {
  const { address } = await params;

  if (!isValidSolanaAddress(address)) {
    return NextResponse.json(
      { error: "Invalid Solana wallet address (expected base58, 32–44 chars)." },
      { status: 400 }
    );
  }

  let client;
  try {
    client = clientFromEnv();
  } catch (e) {
    return NextResponse.json(
      { error: "Server is not configured: " + e.message },
      { status: 500 }
    );
  }

  const [balances, pnl, transfers, trades] = await Promise.allSettled([
    client.getWalletBalances(address),
    client.getWalletPnl(address),
    client.getWalletTransfers(address, "solana"),
    client.getWalletTrades(address, "solana"),
  ]);

  const pick = (r) => (r.status === "fulfilled" ? r.value : null);
  const errOf = (r) =>
    r.status === "rejected"
      ? { message: r.reason?.message ?? "unknown error", status: r.reason?.status ?? null }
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

  return NextResponse.json({
    address,
    generatedAt: new Date().toISOString(),
    attribution: "Data by CoinGecko",
    data: {
      balances: pick(balances),
      pnl: pick(pnl),
      transfers: pick(transfers),
      trades: pick(trades),
    },
    errors,
  });
}
