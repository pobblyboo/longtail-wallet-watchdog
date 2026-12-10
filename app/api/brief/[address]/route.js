import { NextResponse } from "next/server";
import { fetchWalletData } from "@/lib/walletData";
import { summarizeWallet, detectChanges } from "@/lib/brief";
import { writeMemo } from "@/lib/memo";
import { saveSnapshot, loadSnapshot, saveBrief } from "@/lib/store";

/**
 * GET /api/brief/[address]
 *
 * The agent core in one call: fetch the wallet's CoinGecko data, summarize
 * it into grounded facts, detect changes vs the previous snapshot, write
 * a plain-language memo (LLM when available, deterministic template
 * otherwise), store the snapshot + brief, and return the brief.
 *
 * Response: { address, generatedAt, attribution, memo, facts, changes, errors }
 * `memo.writer` is "llm" or "template". `changes` is empty on the first
 * scan of a wallet (nothing to compare against yet).
 */
export async function GET(_request, { params }) {
  const { address } = await params;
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
    return NextResponse.json(brief);
  } catch (e) {
    const msg = e.message ?? "unknown error";
    const status = /Invalid Solana/.test(msg)
      ? 400
      : /not configured|COINGECKO_API_KEY/.test(msg)
        ? 500
        : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
