/**
 * Wallet Watchdog — memo writer.
 *
 * Two writers, one contract: the memo may only restate numbers that are
 * already in the facts object (which come from CoinGecko tool calls).
 * The LLM writer (Dahl DeepSeek V4 Flash) gets the facts JSON and is
 * instructed to output strict JSON; anything it returns is validated and
 * re-checked against the facts before use. If the LLM is unavailable
 * (no DAHL_API_KEY configured, 429, bad JSON, any error) the writer falls
 * back to the deterministic template memo — the brief is never blocked
 * on the LLM.
 *
 * The Dahl key is server-side only (process.env.DAHL_API_KEY). It is
 * never logged, never committed, and never sent to the browser. Without
 * it, the template writer is used and the brief is labelled as such.
 */

const DAHL_BASE_URL =
  process.env.DAHL_BASE_URL || "https://inference.dahl.global/v1";
const DAHL_MODEL =
  process.env.DAHL_MODEL || "deepseek-ai/DeepSeek-V4-Flash-0731";

const money = (v) =>
  v === null || v === undefined
    ? "?"
    : v.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      });

/** Deterministic memo — pure function of the facts, no LLM involved. */
export function writeTemplateMemo(facts) {
  const t = facts.totals;
  const bullets = [];

  bullets.push(
    `Portfolio is worth ${money(t.totalValueUsd)} across ${t.holdingsCount} holding${t.holdingsCount === 1 ? "" : "s"}` +
      (t.unpriceableCount > 0
        ? ` (${t.unpriceableCount} holding${t.unpriceableCount === 1 ? "" : "s"} could not be priced, value unknown)`
        : "") +
      "."
  );

  if (facts.topHoldings.length > 0) {
    const top = facts.topHoldings
      .slice(0, 3)
      .map(
        (h) =>
          `${h.symbol} ${money(h.valueUsd)}${h.sharePct !== null ? ` (${h.sharePct}%)` : ""}`
      )
      .join(", ");
    bullets.push(`Largest holdings: ${top}.`);
  }

  if (facts.biggestMover) {
    const m = facts.biggestMover;
    bullets.push(
      `Biggest 24h mover: ${m.symbol} ${m.change24h >= 0 ? "+" : ""}${m.change24h.toFixed(1)}% (holding worth ${money(m.valueUsd)}).`
    );
  }

  const p = facts.pnl;
  if (p.perToken.length > 0 || p.totalUsd !== 0) {
    bullets.push(
      `PnL: realized ${money(p.realizedUsd)}, unrealized ${money(p.unrealizedUsd)}, total ${money(p.totalUsd)}.` +
        (p.best
          ? ` Best token: ${p.best.symbol} ${money(p.best.totalUsd)}.`
          : "") +
        (p.worst && p.worst !== p.best
          ? ` Worst token: ${p.worst.symbol} ${money(p.worst.totalUsd)}.`
          : "")
    );
  }

  const tr = facts.transfers;
  if (tr.count > 0) {
    bullets.push(
      `${tr.count} transfer${tr.count === 1 ? "" : "s"} on record (${tr.inCount} in, ${tr.outCount} out).` +
        (tr.largestIn
          ? ` Largest inflow: ${money(tr.largestIn.valueUsd)} of ${tr.largestIn.symbol}.`
          : "") +
        (tr.largestOut
          ? ` Largest outflow: ${money(tr.largestOut.valueUsd)} of ${tr.largestOut.symbol}.`
          : "")
    );
  }

  const td = facts.trades;
  if (td.count > 0) {
    bullets.push(
      `${td.count} trade${td.count === 1 ? "" : "s"} on record (${td.buys} buys, ${td.sells} sells), ${money(td.volumeUsd)} volume.` +
        (td.largest
          ? ` Largest single trade: ${td.largest.side ?? "?"} ${money(td.largest.valueUsd)} of ${td.largest.symbol}.`
          : "")
    );
  }

  if (facts.missing.length > 0) {
    bullets.push(
      `Note: could not load ${facts.missing.join(", ")} this time, so this brief is partial.`
    );
  }

  const headline =
    t.totalValueUsd > 0
      ? `Wallet brief: ${money(t.totalValueUsd)} across ${t.holdingsCount} holdings`
      : `Wallet brief: no priced holdings found`;

  return {
    headline,
    bullets,
    watch: facts.flags.map((f) => f.text),
    writer: "template",
  };
}

/** LLM memo via Dahl (DeepSeek V4 Flash). Returns null on any failure. */
export async function writeLlmMemo(facts) {
  const key = process.env.DAHL_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(`${DAHL_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: DAHL_MODEL,
        messages: [
          {
            role: "system",
            content:
              "You write short wallet briefs. You are given ONLY a JSON object of verified facts (every number comes from the CoinGecko API). Write a brief using ONLY those numbers — never invent, round into existence, or guess a number that is not in the facts. If a value is null, say it is unknown. Reply with strict JSON only, no markdown fences: {\"headline\": string, \"bullets\": string[3-6], \"watch\": string[]}. Keep bullets to one or two sentences each, plain language.",
          },
          { role: "user", content: JSON.stringify(facts) },
        ],
        max_tokens: 600,
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) return null;
    const body = await res.json();
    let text = body?.choices?.[0]?.message?.content ?? "";
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const memo = JSON.parse(text);
    if (
      typeof memo.headline !== "string" ||
      !Array.isArray(memo.bullets) ||
      memo.bullets.length === 0 ||
      !memo.bullets.every((b) => typeof b === "string")
    ) {
      return null;
    }
    // Grounding check: every $ amount in the memo must appear in the facts.
    const factsText = JSON.stringify(facts);
    const amounts = text.match(/\$[\d,]+(?:\.\d+)?/g) ?? [];
    const grounded = amounts.every((a) => {
      const n = parseFloat(a.replace(/[$,]/g, ""));
      return factsText.includes(String(Math.round(n))) || factsText.includes(a.replace(/[$,]/g, ""));
    });
    if (!grounded) return null;
    return {
      headline: memo.headline,
      bullets: memo.bullets,
      watch: Array.isArray(memo.watch)
        ? memo.watch.filter((w) => typeof w === "string")
        : facts.flags.map((f) => f.text),
      writer: "llm",
    };
  } catch {
    return null;
  }
}

/** Write a memo: try the LLM first, fall back to the template writer. */
export async function writeMemo(facts) {
  const llm = await writeLlmMemo(facts);
  if (llm) return llm;
  return writeTemplateMemo(facts);
}
