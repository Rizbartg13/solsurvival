# SolSurvival

SolSurvival tracks recently created Solana token pools and asks a narrow question: which launch venue's tokens still show meaningful pool liquidity after seven and thirty days? It stores one CoinGecko Onchain snapshot per token per day. Results are descriptive, source-linked, and show observation coverage beside every rate.

> **Demo:** FreeMilk builds a private preview after the first publish. A public Vercel deployment, its daily cron, and the Supabase project still need to be connected and configured before this can be called a live dataset.

## Run locally

Requires Node.js 22+, CoinGecko Onchain access, and a Supabase project.

```sh
npm install
cp .env.example .env.local
# Fill the server-only values in .env.local, then run supabase/schema.sql.
npm run dev
```

`npm test` runs the cohort-metric unit tests. Never expose the service-role key in a `NEXT_PUBLIC_` variable or commit a real key.

## How CoinGecko API is used

The server reads CoinGecko Onchain's Solana `new_pools` feed (up to ten pages, covering pools created within its newest 48 hours) to seed a fixed sample of up to 100 distinct tokens. It then refreshes each saved pool daily through the specific-pool endpoint and stores the provider's DEX label, creation timestamp, reserve liquidity, token price, and 24-hour pool volume. A missing reserve or price stays null, never zero. The sample is deliberately capped so every tracked pool can receive daily requests; it is not a census of Solana launches.

## How Solana is used

The tracked universe is newly created token pools on CoinGecko Onchain's `solana` network. No wallet, transaction, or custom Solana program is involved. This is a read-only Solana onchain-data analytics product, and venue labels reflect CoinGecko's pool/DEX metadata rather than an independently verified launchpad registry.

## Keterbatasan data

Day-7 and day-30 liquidity are reported only when a stored snapshot falls within 1.5 days of the target pool age. A token becomes age-eligible after it reaches the start of that window; a missing snapshot remains uncovered, and a missing reserve is not treated as a survivor or a zero. A scheduled collector must run daily and enough time must pass before day-7/day-30 cohorts mature. The app does not infer historical liquidity from price candles or call a first observed price the launch price. A DEX name is a venue proxy, not proof of which launchpad minted a token. The $10,000 liquidity threshold is a transparent measurement rule, not a universal definition of a surviving token.

A survival rate uses only tokens with a non-null reserve measurement in the relevant age window. The dashboard separately reports observed snapshots, liquidity measurements, eligible token count, and coverage; immature tokens do not depress coverage, and missing observations are not silently counted as dead or alive. Snapshot age is estimated using the midpoint of its UTC date because the database stores a date rather than an exact collection timestamp.

## Storage and daily collection

1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql); it creates both the immutable cohort registry and daily snapshot table.
2. Set `COINGECKO_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and a long random `CRON_SECRET` as server-only environment variables.
3. Deploy the Next.js app to Vercel and enable the included daily Cron at 00:05 UTC. Vercel sends the configured `CRON_SECRET` as a Bearer token.
4. The endpoint is `POST /api/cron/daily`; manual requests must use the same authorization header. It is idempotent for each token/date and refreshes the saved cohort each day.

FreeMilk's preview does not run scheduled jobs. Configure the same variables in Vercel to build a durable public collection; local container storage is not used for snapshots.

## Images

The SVG files below are illustrative dashboard layouts, not live data captures. Replace them with deployed screenshots after the first scheduled snapshots have accumulated.

![Launchpad survival overview illustration](docs/screenshots/overview.svg)

![Day-seven cohort detail illustration](docs/screenshots/cohort-detail.svg)

## Attribution

**Powered by CoinGecko API** — pool, reserve, price, volume, and OHLCV data are sourced from CoinGecko Onchain. SolSurvival is a descriptive data project, not a token endorsement or financial advice.
