const PAGE_SIZE = 1000;
const WRITE_BATCH_SIZE = 200;

function config() {
  const baseUrl = process.env.SUPABASE_URL?.trim().replace(/\/$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!baseUrl || !serviceKey) {
    const error = new Error("SolSurvival needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in its server settings.");
    error.status = 503;
    throw error;
  }
  return { baseUrl, serviceKey };
}

async function request(path, options = {}) {
  const { baseUrl, serviceKey } = config();
  let response;
  try {
    response = await fetch(`${baseUrl}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        accept: "application/json",
        ...options.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    const error = new Error("Supabase could not be reached. Check the project URL and try again.");
    error.status = 502;
    throw error;
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    const error = new Error(`Supabase returned HTTP ${response.status}. Apply supabase/schema.sql and check its server settings.${detail ? ` ${detail}` : ""}`);
    error.status = response.status === 401 || response.status === 403 ? 503 : response.status;
    throw error;
  }
  return response;
}

export async function readAllSnapshots() {
  const all = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const query = new URLSearchParams({ select: "*", order: "snapshot_date.asc", limit: String(PAGE_SIZE), offset: String(offset) });
    const response = await request(`launch_snapshots?${query}`);
    const page = await response.json();
    all.push(...page);
    if (page.length < PAGE_SIZE) return all;
  }
}

export async function readTrackedPools() {
  const query = new URLSearchParams({ select: "*", order: "first_seen_at.asc" });
  const response = await request(`tracked_pools?${query}`);
  return response.json();
}

async function upsert(table, conflictColumn, rows) {
  let written = 0;
  for (let offset = 0; offset < rows.length; offset += WRITE_BATCH_SIZE) {
    const batch = rows.slice(offset, offset + WRITE_BATCH_SIZE);
    const query = new URLSearchParams({ on_conflict: conflictColumn });
    await request(`${table}?${query}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(batch),
    });
    written += batch.length;
  }
  return written;
}

export async function upsertTrackedPools(rows) {
  const unique = new Map((rows || []).filter((row) => row?.token_address && row?.pool_address).map((row) => [row.token_address, row]));
  return upsert("tracked_pools", "token_address", [...unique.values()]);
}

export async function upsertSnapshots(rows) {
  const unique = new Map((rows || []).filter((row) => row?.snapshot_date && row?.token_address).map((row) => [row.token_address, row]));
  return upsert("launch_snapshots", "snapshot_date,token_address", [...unique.values()]);
}
