"use client";

import { useEffect, useState } from "react";

/**
 * Wallet Watchdog dashboard.
 *
 * Paste any Solana wallet address → "Scan wallet" writes a plain-language
 * brief from live CoinGecko data (balances, PnL, transfers, trades), with
 * every number traced to its source. Demo wallets are one click away, and
 * "Scan watchlist" briefs every wallet on the watchlist at once.
 * Brief history comes from /api/briefs.
 */

const money = (v) =>
  v === null || v === undefined
    ? "?"
    : v.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      });

const short = (a) => (a && a.length > 16 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

const card = {
  border: "1px solid #e5e5e5",
  borderRadius: 12,
  padding: 16,
  background: "#fff",
};

const chip = {
  border: "1px solid #d0d0d0",
  borderRadius: 999,
  padding: "6px 12px",
  background: "#fafafa",
  cursor: "pointer",
  fontSize: 13,
};

function FactsGrid({ facts }) {
  const cells = [
    ["Portfolio value", money(facts.totals.totalValueUsd)],
    ["Holdings", `${facts.totals.holdingsCount} tokens`],
    [
      "PnL (realized / unrealized)",
      `${money(facts.pnl.realizedUsd)} / ${money(facts.pnl.unrealizedUsd)}`,
    ],
    [
      "Trades",
      `${facts.trades.count} (${facts.trades.buys} buys, ${facts.trades.sells} sells) · ${money(facts.trades.volumeUsd)} volume`,
    ],
    [
      "Transfers",
      `${facts.transfers.count} (${facts.transfers.inCount} in, ${facts.transfers.outCount} out)`,
    ],
    [
      "Unpriceable",
      facts.totals.unpriceableCount > 0
        ? `${facts.totals.unpriceableCount} holding(s) — value unknown`
        : "none",
    ],
  ];
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
        gap: 12,
        marginTop: 16,
      }}
    >
      {cells.map(([label, value]) => (
        <div key={label} style={{ ...card, padding: "12px 14px" }}>
          <div style={{ fontSize: 12, color: "#666" }}>{label}</div>
          <div style={{ fontSize: 16, fontWeight: 600, marginTop: 4 }}>
            {value}
          </div>
        </div>
      ))}
    </div>
  );
}

function BriefView({ brief }) {
  const { memo, facts, changes, errors } = brief;
  return (
    <section style={{ ...card, marginTop: 24 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <h2 style={{ margin: 0, fontSize: 20 }}>{memo.headline}</h2>
        <span
          style={{
            fontSize: 12,
            color: "#555",
            border: "1px solid #ddd",
            borderRadius: 999,
            padding: "4px 10px",
            height: "fit-content",
          }}
          title={
            memo.writer === "llm"
              ? "Memo written by the Dahl DeepSeek V4 Flash model from verified CoinGecko facts"
              : "Memo written by the deterministic template writer from verified CoinGecko facts"
          }
        >
          writer: {memo.writer === "llm" ? "AI (DeepSeek V4 Flash)" : "template"}
        </span>
      </div>
      <p style={{ color: "#666", fontSize: 13, margin: "8px 0 0" }}>
        Wallet {short(brief.address)} · generated {brief.generatedAt} ·
        Data by CoinGecko
      </p>

      <ul style={{ lineHeight: 1.6, paddingLeft: 20 }}>
        {memo.bullets.map((b, i) => (
          <li key={i}>{b}</li>
        ))}
      </ul>

      {memo.watch.length > 0 && (
        <div
          style={{
            background: "#fff8e1",
            border: "1px solid #f0d48a",
            borderRadius: 8,
            padding: "10px 14px",
          }}
        >
          <strong>Watch out:</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>
            {memo.watch.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {changes.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <strong>Changed since the last brief:</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>
            {changes.map((c, i) => (
              <li key={i}>{c.text}</li>
            ))}
          </ul>
        </div>
      )}

      <FactsGrid facts={facts} />

      {facts.topHoldings.length > 0 && (
        <div style={{ marginTop: 16, overflowX: "auto" }}>
          <h3 style={{ margin: "0 0 8px" }}>Top holdings</h3>
          <table
            style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}
          >
            <thead>
              <tr style={{ textAlign: "left", color: "#666" }}>
                <th style={{ padding: "6px 8px" }}>Token</th>
                <th style={{ padding: "6px 8px" }}>Balance</th>
                <th style={{ padding: "6px 8px" }}>Value</th>
                <th style={{ padding: "6px 8px" }}>24h</th>
              </tr>
            </thead>
            <tbody>
              {facts.topHoldings.map((h) => (
                <tr key={h.mint || h.symbol} style={{ borderTop: "1px solid #eee" }}>
                  <td style={{ padding: "6px 8px" }}>
                    <strong>{h.symbol}</strong>{" "}
                    <span style={{ color: "#888" }}>{h.name}</span>
                  </td>
                  <td style={{ padding: "6px 8px" }}>
                    {h.balance !== null
                      ? h.balance.toLocaleString("en-US", { maximumFractionDigits: 4 })
                      : "?"}
                  </td>
                  <td style={{ padding: "6px 8px" }}>{money(h.valueUsd)}</td>
                  <td style={{ padding: "6px 8px" }}>
                    {h.change24h !== null
                      ? `${h.change24h >= 0 ? "+" : ""}${h.change24h.toFixed(1)}%`
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {Object.keys(errors ?? {}).length > 0 && (
        <p style={{ color: "#b00020", marginTop: 16 }}>
          Unavailable:{" "}
          {Object.entries(errors)
            .map(([k, v]) => `${k} (${v.message})`)
            .join(", ")}
        </p>
      )}

      <details style={{ marginTop: 16 }}>
        <summary>Sources (raw facts)</summary>
        <pre
          style={{
            background: "#f6f6f6",
            padding: 12,
            overflow: "auto",
            fontSize: 12,
          }}
        >
          {JSON.stringify({ facts, changes }, null, 2)}
        </pre>
      </details>
    </section>
  );
}

export default function Home() {
  const [address, setAddress] = useState("");
  const [watchlist, setWatchlist] = useState([]);
  const [brief, setBrief] = useState(null);
  const [history, setHistory] = useState({});
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/scan")
      .then((r) => r.json())
      .then((b) => setWatchlist(b.wallets ?? []))
      .catch(() => {});
    fetch("/api/briefs")
      .then((r) => r.json())
      .then((b) => setHistory(b.briefs ?? {}))
      .catch(() => {});
  }, []);

  async function scanOne(addr) {
    const target = (addr ?? address).trim();
    if (!target) return;
    setError("");
    setBrief(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/brief/${encodeURIComponent(target)}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      setBrief(body);
      setHistory((h) => ({ ...h, [body.address]: [body, ...(h[body.address] ?? [])] }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function scanAll() {
    setError("");
    setScanning(true);
    try {
      const res = await fetch("/api/scan", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      const done = body.results.filter((r) => r.ok).length;
      setError(
        done === body.scanned
          ? ""
          : `Scanned ${done}/${body.scanned} watchlist wallets — see history below.`
      );
      const fresh = await fetch("/api/briefs").then((r) => r.json());
      setHistory(fresh.briefs ?? {});
    } catch (err) {
      setError(err.message);
    } finally {
      setScanning(false);
    }
  }

  return (
    <main style={{ maxWidth: 860, margin: "48px auto", padding: "0 16px" }}>
      <h1>Wallet Watchdog</h1>
      <p>
        A Solana wallet-monitoring agent. Paste any wallet address and get a
        plain-language brief of what changed — balances, PnL, transfers and
        trades — with every number traced to CoinGecko data. The watchdog
        also scans its watchlist on a schedule and keeps a brief archive.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          scanOne();
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Solana wallet address"
          spellCheck={false}
          style={{ flex: 1, padding: "10px 12px", fontSize: 15 }}
        />
        <button
          type="submit"
          disabled={loading || !address.trim()}
          style={{ padding: "10px 18px", fontSize: 15, cursor: "pointer" }}
        >
          {loading ? "Scanning…" : "Scan wallet"}
        </button>
      </form>

      {watchlist.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, color: "#666", marginBottom: 8 }}>
            Demo wallets (one click):
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {watchlist.map((w) => (
              <button
                key={w.address}
                type="button"
                style={chip}
                title={w.label}
                onClick={() => {
                  setAddress(w.address);
                  scanOne(w.address);
                }}
              >
                {w.label ?? short(w.address)}
              </button>
            ))}
            <button
              type="button"
              style={chip}
              disabled={scanning}
              onClick={scanAll}
              title="Brief every wallet on the watchlist"
            >
              {scanning ? "Scanning watchlist…" : "Scan watchlist"}
            </button>
          </div>
        </div>
      )}

      {error && <p style={{ color: "#b00020" }}>Error: {error}</p>}

      {brief && <BriefView brief={brief} />}

      {Object.keys(history).length > 0 && (
        <section style={{ marginTop: 32 }}>
          <h2>Brief archive</h2>
          {Object.entries(history).map(([addr, list]) => (
            <div key={addr} style={{ ...card, marginTop: 12 }}>
              <strong>{short(addr)}</strong>
              <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
                {list.slice(0, 3).map((b, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => setBrief(b)}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        color: "#1a73e8",
                        cursor: "pointer",
                        textAlign: "left",
                        fontSize: 14,
                      }}
                    >
                      {b.generatedAt} — {b.memo.headline}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <p style={{ color: "#666", fontSize: 13, marginTop: 32 }}>
        Data by CoinGecko · Solana onchain data via CoinGecko onchain
        endpoints (network: solana) · Cross-checked against the public Solana
        RPC · Built for the Long Tail Hackathon (CoinGecko API × Superteam),
        AI Agents track.
      </p>
    </main>
  );
}
