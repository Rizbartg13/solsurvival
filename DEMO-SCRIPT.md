# SolSurvival demo script (about 2 minutes)

1. Start with the question: “Which new-token venue has more pools that still show at least $10,000 in liquidity after seven days?”
2. Show the survival chart and read both the observed rate and its measured/eligible coverage. Explain that a small sample is descriptive, not predictive.
3. Open the newest-token table and show the pool creation date, venue label, latest liquidity, and status.
4. Explain that the selected sample is capped at 100 tokens and that its pool/venue labels come from CoinGecko's metadata, not an independently verified launchpad registry.
5. Show a token too young to be day-7 eligible: it is excluded from the eligible denominator rather than reported as a failed survivor.
6. Close with the data limit: day-30 liquidity appears only after a day-30 snapshot; OHLCV candles are prices, not historical liquidity.
