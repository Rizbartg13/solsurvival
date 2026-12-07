import test from "node:test";
import assert from "node:assert/strict";
import { summarizeCohorts, chooseDaySnapshot } from "../lib/metrics.js";

const now = new Date("2026-12-10T00:00:00.000Z");

function row(token_address, age_days, liquidity_usd, dex_name = "PumpSwap") {
  const created = new Date(now.getTime() - age_days * 86400000).toISOString();
  const snapshot_date = new Date(now.getTime() - Math.max(0, age_days - 7) * 86400000).toISOString().slice(0, 10);
  return { token_address, token_name: token_address, token_symbol: "T", dex_name, pool_created_at: created, snapshot_date, liquidity_usd };
}

test("day snapshot selects only observations near the requested age", () => {
  const rows = [row("a", 6.8, 25000), row("a", 8.1, 23000), row("a", 13, 10000)];
  assert.equal(chooseDaySnapshot(rows, 7)?.liquidity_usd, 25000);
  assert.equal(chooseDaySnapshot(rows, 30), null);
});

test("survival reports measured coverage and never counts missing observations as survivors", () => {
  const rows = [row("a", 7, 12000), row("b", 7, 8000), row("c", 9, null), row("d", 3, 50000)];
  const result = summarizeCohorts(rows, { now, liquidityFloorUsd: 10000 });
  const pump = result.launchpads.find((item) => item.name === "PumpSwap");
  assert.equal(pump.trackedTokens, 4);
  assert.equal(pump.day7.observed, 3);
  assert.equal(pump.day7.survivors, 1);
  assert.equal(pump.day7.survivalRate, 50);
  assert.equal(pump.day7.liquidityMeasured, 2);
  assert.equal(pump.day7.coverageRate, 100);
  assert.equal(pump.day30.survivalRate, null);
});



test("saved age-eligible tokens without snapshots stay in the coverage denominator", () => {
  const rows = [row("a", 7, 12000)];
  const trackedPools = [
    { token_address: "a", dex_name: "PumpSwap", pool_created_at: row("a", 7, 12000).pool_created_at },
    { token_address: "b", dex_name: "PumpSwap", pool_created_at: row("b", 8, 12000).pool_created_at },
    { token_address: "c", dex_name: "PumpSwap", pool_created_at: row("c", 3, 12000).pool_created_at },
  ];
  const result = summarizeCohorts(rows, { now, trackedPools });
  const pump = result.launchpads.find((item) => item.name === "PumpSwap");
  assert.equal(pump.trackedTokens, 3);
  assert.equal(pump.day7.eligible, 2);
  assert.equal(pump.day7.observed, 1);
  assert.equal(pump.day7.coverageRate, 50);
});