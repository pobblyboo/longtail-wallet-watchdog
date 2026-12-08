"use client";

import { useState } from "react";

/**
 * Day-1 demo page: paste a Solana wallet address → the page calls
 * /api/wallet/[address] (server-side CoinGecko calls) and shows a raw
 * summary of the four wallet endpoints. The memo writer + brief UI land
 * on 10–11 Dec; today this proves the data pipeline end to end.
 */
export default function Home() {
  const [address, setAddress] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function scan(e) {
    e.preventDefault();
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const res = await fetch(
        `/api/wallet/${encodeURIComponent(address.trim())}`
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      setResult(body);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const count = (v) =>
    Array.isArray(v?.data) ? v.data.length : v?.data ? "—" : "—";

  return (
    <main style={{ maxWidth: 720, margin: "48px auto", padding: "0 16px" }}>
      <h1>Wallet Watchdog</h1>
      <p>
        Paste any Solana wallet address. The watchdog pulls its balances, PnL,
        transfers and trades from CoinGecko and writes a plain-language brief
        of what changed — every number traced to its source.
      </p>

      <form onSubmit={scan} style={{ display: "flex", gap: 8 }}>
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

      {error && <p style={{ color: "#b00020" }}>Error: {error}</p>}

      {result && (
        <section style={{ marginTop: 24 }}>
          <h2>Wallet data — {result.address}</h2>
          <p style={{ color: "#666", fontSize: 13 }}>
            Generated {result.generatedAt} · Data by CoinGecko
          </p>
          <ul>
            <li>Balances: {count(result.data.balances)} tokens</li>
            <li>PnL: {result.data.pnl ? "received" : "missing"}</li>
            <li>Transfers: {count(result.data.transfers)} entries</li>
            <li>Trades: {count(result.data.trades)} entries</li>
          </ul>
          {Object.keys(result.errors).length > 0 && (
            <p style={{ color: "#b00020" }}>
              Unavailable:{" "}
              {Object.entries(result.errors)
                .map(([k, v]) => `${k} (${v.message})`)
                .join(", ")}
            </p>
          )}
          <details>
            <summary>Raw JSON</summary>
            <pre
              style={{
                background: "#f6f6f6",
                padding: 12,
                overflow: "auto",
                fontSize: 12,
              }}
            >
              {JSON.stringify(result, null, 2)}
            </pre>
          </details>
        </section>
      )}
    </main>
  );
}
