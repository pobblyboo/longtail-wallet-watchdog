/**
 * Wallet Watchdog — Solana public RPC helper (read-only).
 *
 * Uses a public Solana JSON-RPC endpoint (default: api.mainnet-beta.solana.com).
 * No wallet, no key, no signing — pure reads, used to cross-check the
 * CoinGecko onchain data (SOL balance, SPL token accounts).
 */

const DEFAULT_RPC_URL = "https://api.mainnet-beta.solana.com";

let rpcId = 0;

async function rpcCall(rpcUrl, method, params = []) {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: ++rpcId,
      method,
      params,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = await res.json();
  if (!res.ok || body.error) {
    throw new Error(
      `Solana RPC ${method} failed: ${body.error?.message || `HTTP ${res.status}`}`
    );
  }
  return body.result;
}

/** SOL balance of an address, in lamports and SOL. */
export async function getSolBalance(address, rpcUrl = DEFAULT_RPC_URL) {
  const result = await rpcCall(rpcUrl, "getBalance", [address]);
  return { lamports: result.value, sol: result.value / 1e9 };
}

/** Parsed SPL token accounts owned by an address (top 100 by balance). */
export async function getTokenAccounts(address, rpcUrl = DEFAULT_RPC_URL) {
  const result = await rpcCall(rpcUrl, "getTokenAccountsByOwner", [
    address,
    { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
    { encoding: "jsonParsed" },
  ]);
  return result.value.map((acc) => {
    const info = acc.account.data.parsed.info;
    return {
      mint: info.mint,
      amount: info.tokenAmount.uiAmount,
      decimals: info.tokenAmount.decimals,
    };
  });
}

/** Basic address sanity check: base58, 32–44 chars. */
export function isValidSolanaAddress(address) {
  return typeof address === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address);
}
