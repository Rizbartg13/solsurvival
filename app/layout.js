import "./globals.css";

export const metadata = {
  title: "SolSurvival — Solana Launchpad Survival",
  description: "Track new Solana token pools and compare observed liquidity survival by launch venue.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
