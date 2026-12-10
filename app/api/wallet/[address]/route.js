import { NextResponse } from "next/server";
import { fetchWalletData } from "@/lib/walletData";

/**
 * GET /api/wallet/[address]
 *
 * Fetches the four CoinGecko Analyst wallet endpoints for a Solana wallet
 * and returns them as one JSON payload — the raw material every Watchdog
 * brief is written from. All CoinGecko calls happen server-side; the API
 * key never leaves the server.
 *
 * Response shape:
 *   { address, generatedAt, attribution, data: { balances, pnl, transfers, trades },
 *     crossCheck: { sol, lamports } | { error }, errors: {...} }
 * An endpoint that fails does not fail the whole response — its error is
 * reported under `errors` so the brief writer can say what is missing.
 */
export async function GET(_request, { params }) {
  const { address } = await params;
  try {
    const payload = await fetchWalletData(address);
    return NextResponse.json(payload);
  } catch (e) {
    const msg = e.message ?? "unknown error";
    const status = /Invalid Solana/.test(msg) ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
