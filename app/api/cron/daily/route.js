import { NextResponse } from "next/server";
import { collectRecentPools } from "../../../../lib/coingecko.js";
import { readTrackedPools, upsertTrackedPools, upsertSnapshots } from "../../../../lib/supabase.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  return collect(request);
}

export async function POST(request) {
  return collect(request);
}

async function collect(request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ error: "Daily collector is not configured. Add CRON_SECRET to the server environment." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const existingPools = await readTrackedPools();
    const { rows, trackedPools, candidatePools, note } = await collectRecentPools(existingPools);
    await upsertTrackedPools(trackedPools);
    const saved = await upsertSnapshots(rows);
    return NextResponse.json({ ok: true, snapshotDate: rows[0]?.snapshot_date || null, candidatePools, trackedTokens: trackedPools.length, tokensSaved: saved, note });
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    return NextResponse.json({ error: error?.message || "The daily snapshot failed." }, { status });
  }
}
