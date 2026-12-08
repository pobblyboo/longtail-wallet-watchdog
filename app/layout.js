export const metadata = {
  title: "Wallet Watchdog — Solana wallet briefs, grounded in CoinGecko data",
  description:
    "Paste any Solana wallet address and get a plain-language brief of what changed: balances, PnL, transfers and trades, every number traced to CoinGecko data.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0 }}>
        {children}
        <footer
          style={{
            maxWidth: 720,
            margin: "48px auto 24px",
            padding: "0 16px",
            fontSize: 13,
            color: "#666",
          }}
        >
          Data by CoinGecko. Built for the Long Tail Hackathon (CoinGecko API ×
          Superteam).
        </footer>
      </body>
    </html>
  );
}
