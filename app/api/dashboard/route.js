import { NextResponse } from "next/server";
import { readAllSnapshots, readTrackedPools } from "../../../lib/supabase.js";
import { summarizeCohorts, latestTokens } from "../../../lib/metrics.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [rows, trackedPools] = await Promise.all([readAllSnapshots(), readTrackedPools()]);
    const summary = summarizeCohorts(rows, { trackedPools });
    return NextResponse.json({ summary, latest: latestTokens(rows, 50), lastCollectedAt: rows.at(-1)?.snapshot_date || null });
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    return NextResponse.json({ error: error?.message || "Dashboard data is unavailable." }, { status });
  }
}
