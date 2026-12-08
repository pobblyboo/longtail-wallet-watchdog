# Wallet Watchdog

A Solana wallet-monitoring agent that writes periodic briefs in plain language:
what changed in a wallet, which tokens moved most, realized/unrealized PnL,
and unusual activity (large outflows, new tokens in, unpriceable tokens) —
**every number traced to CoinGecko data**.

Built for the **Long Tail Hackathon** (CoinGecko API × Superteam), **AI Agents
track**. Submission closes 15 Dec 2026, 23:59 UTC.

## Status — 8 Dec 2026 (day 1, scaffold)

- [x] Next.js (Node 22) scaffold + CoinGecko server-side client
- [x] Wallet endpoints wired: `balances`, `pnl`, `transfers`, `trades`
      (`GET /api/wallet/[address]`) + minimal demo page
- [x] Solana public-RPC helper (read-only cross-check, no key)
- [ ] 9 Dec: wallet endpoints + Solana RPC cross-check, seed 2–3 public demo wallets
- [ ] 10 Dec: agent core — watchlist, scheduled scan, change detector, memo writer (Dahl DeepSeek V4 Flash, strict JSON, numbers from tool calls only)
- [ ] 11 Dec: dashboard + deploy to Vercel
- [ ] 12 Dec: polish + README reproduction test + screenshots
- [ ] 13 Dec: demo video ≤ 3 min (slideshow + TTS)
- [ ] 14 Dec: end-to-end test, freeze features
- [ ] 15 Dec: submit before 23:59 UTC

## Setup

```bash
cp .env.example .env   # add your CoinGecko Analyst API key
npm install
npm run dev            # http://localhost:3000
```

Verify the wallet pipeline (needs the key in
`~/workspace/superteam-longtail/.env` or pass an address):

```bash
npm run verify:wallet            # discovers a real wallet via wSOL top holders
npm run verify:wallet <address>  # test a specific Solana wallet
```

## How CoinGecko API is used

CoinGecko is the core of this product — without it, there is no brief.
Every number in a brief comes from a CoinGecko tool call, server-side only:

| Endpoint | Used for |
|---|---|
| `GET /onchain/wallets/{address}/balances` | Token balances held by the wallet |
| `GET /onchain/wallets/{address}/pnl` | Realized + unrealized PnL |
| `GET /onchain/networks/solana/wallets/{address}/transfers` | Transfers in/out (large outflows, new tokens) |
| `GET /onchain/networks/solana/wallets/{address}/trades` | Trades executed by the wallet |
| `GET /simple/price` | USD valuations |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | Finding real public demo wallets |

Base URL: `https://pro-api.coingecko.com/api/v3`, header
`x-cg-pro-api-key` (Analyst plan — 500k calls, 500 RPM, free for the
hackathon until 31 Dec 2026). The key lives in `.env` (server-side) and in
the Vercel environment — it is never committed, never logged, and never sent
to the browser.

Data by CoinGecko — attribution is shown everywhere numbers are displayed.

## How Solana is used

Solana onchain data is the object this agent works on — not decoration:

- The watched object is a **Solana wallet address** (pasted, or read-only
  wallet connection later): its balances, PnL, transfers and trades all come
  from Solana onchain data via the CoinGecko onchain endpoints (`network =
  solana`).
- Balances are cross-checked against the **public Solana RPC**
  (`getBalance`, `getTokenAccountsByOwner`) — no key, no signing, reads only.
- No transactions are ever sent, no wallet is ever connected with signing
  powers, and no seed/private key is involved anywhere.

## Known limitation (8 Dec, this VM)

The VM's egress proxy (`sentinel-policy`, rule `GET /api/v3`) currently
blocks **all** outbound CoinGecko requests that carry an API-key header —
even a dummy key — while keyless public calls succeed (e.g. `/ping` 200,
BTC price live). The key itself was verified working on 7 Dec
(`/ping` 200, BTC price lookup OK) via the same script that now gets a
proxy 403, so this is a network-policy block, not a bad key.

Consequence: live verification of the Analyst wallet endpoints cannot run
from this VM today. The endpoints are wired in code exactly as documented,
the client was tested against a local stub (see `scripts/`), and live
verification will be done from the Vercel deployment (no such proxy) on
11 Dec — or from a browser session if the parent agent arranges one.

## License

MIT
