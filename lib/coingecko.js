const BASE_URL = "https://pro-api.coingecko.com/api/v3";
const NETWORK = "solana";
const MAX_TRACKED_TOKENS = 100;
const MAX_NEW_POOL_PAGES = 10;
const POOL_FETCH_CONCURRENCY = 20;
const QUOTE_MINTS = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2q8pZ8J8M7dDg5vdFqQG7AePZ",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);
const QUOTE_SYMBOLS = new Set(["SOL", "WSOL", "USDC", "USDT", "USDS", "EURC"]);

function numberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function included(items, type, id) {
  return items?.find((item) => item.type === type && item.id === id)?.attributes ?? {};
}

function tokenSide(id, items, price) {
  const token = included(items, "token", id);
  const address = token.address || String(id || "").replace(/^solana_/, "");
  return { address, name: token.name || "", symbol: token.symbol || "", price: numberOrNull(price) };
}

function mapPool(item, includedItems = []) {
  const attributes = item?.attributes || {};
  const baseId = item?.relationships?.base_token?.data?.id;
  const quoteId = item?.relationships?.quote_token?.data?.id;
  const dexId = item?.relationships?.dex?.data?.id;
  const base = tokenSide(baseId, includedItems, attributes.base_token_price_usd);
  const quote = tokenSide(quoteId, includedItems, attributes.quote_token_price_usd);
  const baseIsQuote = QUOTE_MINTS.has(base.address) || QUOTE_SYMBOLS.has(base.symbol.toUpperCase());
  const token = baseIsQuote ? quote : base;
  const poolAddress = attributes.address || String(item?.id || "").replace(/^solana_/, "");
  const createdAt = attributes.pool_created_at || null;
  if (!token.address || !poolAddress || !Number.isFinite(Date.parse(createdAt || ""))) return null;
  const dex = included(includedItems, "dex", dexId);

  return {
    token_address: token.address,
    token_name: token.name || attributes.name || "Unknown token",
    token_symbol: token.symbol || "",
    pool_address: poolAddress,
    dex_name: dex.name || dexId || "Unknown venue",
    pool_created_at: createdAt,
    liquidity_usd: numberOrNull(attributes.reserve_in_usd),
    price_usd: token.price,
    volume_24h_usd: numberOrNull(attributes.volume_usd?.h24),
  };
}

async function request(path, params = {}) {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  if (!apiKey) {
    const error = new Error("SolSurvival needs a CoinGecko API key in its server settings.");
    error.status = 503;
    throw error;
  }
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  let response;
  try {
    response = await fetch(url, {
      headers: { "x-cg-pro-api-key": apiKey, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    const error = new Error("CoinGecko Onchain could not be reached. Try the daily collection again shortly.");
    error.status = 502;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(`CoinGecko Onchain returned HTTP ${response.status}. Check API access and rate limits.`);
    error.status = response.status === 401 || response.status === 403 ? 502 : response.status;
    throw error;
  }
  return response.json();
}

async function fetchNewPools(page) {
  return request(`/onchain/networks/${NETWORK}/new_pools`, { page, include: "base_token,quote_token,dex" });
}

async function fetchPool(poolAddress) {
  const payload = await request(`/onchain/networks/${NETWORK}/pools/${encodeURIComponent(poolAddress)}`, { include: "base_token,quote_token,dex" });
  return mapPool(payload.data, payload.included || []);
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await mapper(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function asTrackedPool(pool, existing = null, firstSeenAt) {
  return {
    token_address: pool.token_address,
    token_name: existing?.token_name || pool.token_name,
    token_symbol: existing?.token_symbol || pool.token_symbol,
    pool_address: existing?.pool_address || pool.pool_address,
    dex_name: existing?.dex_name || pool.dex_name,
    pool_created_at: existing?.pool_created_at || pool.pool_created_at,
    first_seen_at: existing?.first_seen_at || firstSeenAt,
  };
}

function snapshotFor(pool, tracked, snapshotDate) {
  return {
    snapshot_date: snapshotDate,
    token_address: tracked.token_address,
    token_name: tracked.token_name,
    token_symbol: tracked.token_symbol,
    pool_address: tracked.pool_address,
    dex_name: tracked.dex_name,
    pool_created_at: tracked.pool_created_at,
    liquidity_usd: pool.liquidity_usd,
    price_usd: pool.price_usd,
    volume_24h_usd: pool.volume_24h_usd,
    launch_price_usd: null,
    data_source: "CoinGecko Onchain",
  };
}

export async function collectRecentPools(existingPools = []) {
  const firstSeenAt = new Date().toISOString();
  const knownByToken = new Map((existingPools || []).filter((pool) => pool?.token_address).map((pool) => [pool.token_address, pool]));
  const newByToken = new Map();
  let candidatePools = 0;
  let pagesFetched = 0;

  if (knownByToken.size < MAX_TRACKED_TOKENS) {
    for (let page = 1; page <= MAX_NEW_POOL_PAGES && knownByToken.size + newByToken.size < MAX_TRACKED_TOKENS; page += 1) {
      const payload = await fetchNewPools(page);
      pagesFetched = page;
      const data = payload.data || [];
      candidatePools += data.length;
      for (const item of data) {
        const pool = mapPool(item, payload.included || []);
        if (pool && !knownByToken.has(pool.token_address) && !newByToken.has(pool.token_address)) {
          newByToken.set(pool.token_address, pool);
          if (knownByToken.size + newByToken.size >= MAX_TRACKED_TOKENS) break;
        }
      }
      if (data.length === 0) break;
    }
  }

  const tracked = [...knownByToken.values()]
    .concat([...newByToken.values()].map((pool) => asTrackedPool(pool, null, firstSeenAt)))
    .slice(0, MAX_TRACKED_TOKENS);
  const newPoolByAddress = new Map([...newByToken.values()].map((pool) => [pool.pool_address, pool]));
  const refreshed = await mapLimit(tracked, POOL_FETCH_CONCURRENCY, async (item) => {
    const fromFeed = newPoolByAddress.get(item.pool_address);
    if (fromFeed) return { pool: fromFeed, tracked: item };
    try {
      const pool = await fetchPool(item.pool_address);
      return pool ? { pool, tracked: item } : null;
    } catch (error) {
      if (error?.status === 404) return null;
      throw error;
    }
  });

  const snapshotDate = new Date().toISOString().slice(0, 10);
  const rows = refreshed.filter(Boolean).map(({ pool, tracked: item }) => snapshotFor(pool, item, snapshotDate));
  const trackingNote = knownByToken.size + newByToken.size >= MAX_TRACKED_TOKENS
    ? `The fixed cohort is capped at ${MAX_TRACKED_TOKENS} tokens; new launches outside it are not included.`
    : `Tracking ${knownByToken.size + newByToken.size} tokens; the recent-pool feed covers only its newest 48 hours.`;
  return {
    rows,
    trackedPools: tracked,
    candidatePools,
    note: `${trackingNote} ${pagesFetched ? `Read ${pagesFetched} recent-pool page${pagesFetched === 1 ? "" : "s"}.` : "Refreshing the saved cohort."}`,
  };
}
