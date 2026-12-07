const DAY_MS = 86400000;
const SNAPSHOT_WINDOW_DAYS = 1.5;
const DEFAULT_LIQUIDITY_FLOOR_USD = 10000;

function snapshotTimestamp(snapshotDate) {
  if (!snapshotDate) return NaN;
  const day = String(snapshotDate).slice(0, 10);
  return Date.parse(`${day}T12:00:00.000Z`);
}

function ageAtSnapshot(row) {
  const createdAt = Date.parse(row.pool_created_at || "");
  const observedAt = snapshotTimestamp(row.snapshot_date);
  if (!Number.isFinite(createdAt) || !Number.isFinite(observedAt)) return null;
  return (observedAt - createdAt) / DAY_MS;
}

function currentAgeDays(row, now) {
  const createdAt = Date.parse(row.pool_created_at || "");
  if (!Number.isFinite(createdAt)) return null;
  return Math.max(0, (now.getTime() - createdAt) / DAY_MS);
}

function hasLiquidity(row) {
  return row.liquidity_usd !== null && row.liquidity_usd !== undefined && Number.isFinite(Number(row.liquidity_usd)) && Number(row.liquidity_usd) >= 0;
}

function compareSnapshots(a, b, targetDay) {
  const distanceA = Math.abs(ageAtSnapshot(a) - targetDay);
  const distanceB = Math.abs(ageAtSnapshot(b) - targetDay);
  if (distanceA !== distanceB) return distanceA - distanceB;
  return String(b.snapshot_date).localeCompare(String(a.snapshot_date));
}

export function chooseDaySnapshot(rows, targetDay, toleranceDays = SNAPSHOT_WINDOW_DAYS) {
  const candidates = (rows || []).filter((row) => {
    const age = ageAtSnapshot(row);
    return Number.isFinite(age) && Math.abs(age - targetDay) <= toleranceDays;
  });
  const measured = candidates.filter(hasLiquidity).sort((a, b) => compareSnapshots(a, b, targetDay));
  if (measured.length) return measured[0];
  return candidates.sort((a, b) => compareSnapshots(a, b, targetDay))[0] || null;
}

function metricForDay(tokens, day, now, liquidityFloorUsd, toleranceDays) {
  const eligibleTokens = tokens.filter((token) => token.ageDays !== null && token.ageDays >= day - toleranceDays);
  const observed = eligibleTokens
    .map((token) => chooseDaySnapshot(token.rows, day, toleranceDays))
    .filter(Boolean);
  const measured = observed.filter(hasLiquidity);
  const survivors = measured.filter((row) => Number(row.liquidity_usd) >= liquidityFloorUsd).length;

  return {
    eligible: eligibleTokens.length,
    observed: observed.length,
    liquidityMeasured: measured.length,
    survivors,
    survivalRate: measured.length ? Math.round((survivors / measured.length) * 100) : null,
    coverageRate: eligibleTokens.length ? Math.round((observed.length / eligibleTokens.length) * 100) : null,
  };
}

export function summarizeCohorts(rows, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const liquidityFloorUsd = Number.isFinite(options.liquidityFloorUsd) ? options.liquidityFloorUsd : DEFAULT_LIQUIDITY_FLOOR_USD;
  const toleranceDays = Number.isFinite(options.toleranceDays) ? options.toleranceDays : SNAPSHOT_WINDOW_DAYS;
  const byToken = new Map();

  for (const row of rows || []) {
    if (!row?.token_address) continue;
    const group = byToken.get(row.token_address) || [];
    group.push(row);
    byToken.set(row.token_address, group);
  }

  const trackedByToken = new Map((options.trackedPools || []).filter((pool) => pool?.token_address).map((pool) => [pool.token_address, pool]));
  const tokenAddresses = new Set([...byToken.keys(), ...trackedByToken.keys()]);
  const tokens = [...tokenAddresses].map((address) => {
    const sorted = [...(byToken.get(address) || [])].sort((a, b) => String(a.snapshot_date).localeCompare(String(b.snapshot_date)));
    const identity = sorted.find((row) => row.pool_created_at) || trackedByToken.get(address) || sorted[0] || {};
    return {
      address,
      rows: sorted,
      venue: identity.dex_name || "Unknown venue",
      ageDays: currentAgeDays(identity, now),
    };
  });

  const byVenue = new Map();
  for (const token of tokens) {
    const group = byVenue.get(token.venue) || [];
    group.push(token);
    byVenue.set(token.venue, group);
  }

  const launchpads = [...byVenue.entries()].map(([name, venueTokens]) => ({
    name,
    trackedTokens: venueTokens.length,
    day7: metricForDay(venueTokens, 7, now, liquidityFloorUsd, toleranceDays),
    day30: metricForDay(venueTokens, 30, now, liquidityFloorUsd, toleranceDays),
  })).sort((a, b) => b.trackedTokens - a.trackedTokens || a.name.localeCompare(b.name));

  return { trackedTokens: tokens.length, launchpads };
}

export function latestTokens(rows, limit = 50, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const liquidityFloorUsd = Number.isFinite(options.liquidityFloorUsd) ? options.liquidityFloorUsd : DEFAULT_LIQUIDITY_FLOOR_USD;
  const latest = new Map();
  for (const row of rows || []) {
    if (!row?.token_address) continue;
    const previous = latest.get(row.token_address);
    if (!previous || String(row.snapshot_date) > String(previous.snapshot_date)) latest.set(row.token_address, row);
  }

  return [...latest.values()]
    .sort((a, b) => String(b.pool_created_at || "").localeCompare(String(a.pool_created_at || "")))
    .slice(0, limit)
    .map((row) => {
      const ageDays = currentAgeDays(row, now);
      const liquidity = hasLiquidity(row) ? Number(row.liquidity_usd) : null;
      let status = "ABOVE FLOOR";
      let statusClass = "good";
      if (liquidity === null) {
        status = "NO RESERVE DATA";
        statusClass = "pending";
      } else if (ageDays !== null && ageDays < 7) {
        status = "IMMATURE";
        statusClass = "pending";
      } else if (liquidity < liquidityFloorUsd) {
        status = "BELOW FLOOR";
        statusClass = "warn";
      }
      return { ...row, ageDays, status, statusClass };
    });
}
