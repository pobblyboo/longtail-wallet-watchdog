import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { fetchWalletData } from "@/lib/walletData";
import { summarizeWallet, detectChanges } from "@/lib/brief";
import { writeMemo } from "@/lib/memo";
import { saveSnapshot, loadSnapshot, saveBrief } from "@/lib/store";

/**
 * POST /api/scan — scan every wallet on the watchlist and write a brief
 * for each (the agent's scheduled run). GET returns the watchlist + the
 * last scan summary.
 *
 * Auth: if CRON_SECRET is set, the request must carry
 * `Authorization: Bearer <CRON_SECRET>` (this is how Vercel Cron calls
 * it). Without a secret configured, the route is open (local dev only).
 */
function authorized(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${secret}`;
}

async function loadWatchlist() {
  try {
    const file = path.join(process.cwd(), "data", "watchlist.json");
    const raw = JSON.parse(await fs.readFile(file, "utf8"));
    return Array.isArray(raw.wallets) ? raw.wallets : [];
  } catch {
    return [];
  }
}

export async function GET() {
  const wallets = await loadWatchlist();
  return NextResponse.json({
    wallets,
    note: "POST to this route to scan every watchlisted wallet and write a brief for each.",
  });
}

export async function POST(request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const wallets = await loadWatchlist();
  const results = [];
  for (const w of wallets) {
    const address = w.address;
    try {
      const prev = await loadSnapshot(address);
      const walletData = await fetchWalletData(address);
      const facts = summarizeWallet(address, walletData);
      const changes = detectChanges(prev, facts);
      const memo = await writeMemo(facts);
      const brief = {
        address,
        generatedAt: facts.generatedAt,
        attribution: facts.attribution,
        memo,
        facts,
        changes,
        errors: walletData.errors,
      };
      await saveSnapshot(address, facts);
      await saveBrief(address, brief);
      results.push({
        address,
        label: w.label ?? null,
        ok: true,
        headline: memo.headline,
        writer: memo.writer,
        changes: changes.length,
      });
    } catch (e) {
      results.push({
        address,
        label: w.label ?? null,
        ok: false,
        error: e.message ?? "unknown error",
      });
    }
  }
  return NextResponse.json({
    scannedAt: new Date().toISOString(),
    scanned: results.length,
    succeeded: results.filter((r) => r.ok).length,
    results,
  });
}
