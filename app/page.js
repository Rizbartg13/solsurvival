"use client";

import { useEffect, useState } from "react";

function money(value) {
  if (value === null || value === undefined) return "—";
  return `$${Number(value).toLocaleString("en-US", { maximumFractionDigits: value < 100 ? 1 : 0 })}`;
}

function date(value) {
  if (!value) return "Tanggal tidak tersedia";
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function ageLabel(days) {
  if (days === null || days === undefined) return "unknown age";
  if (days < 7) return "belum cukup umur";
  return `${Math.floor(days)} days`;
}

export default function Home() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/dashboard", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Dashboard data unavailable.");
        return body;
      })
      .then((body) => { if (active) setData(body); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const latest = data?.latest || [];
  const launchpads = data?.summary?.launchpads || [];
  const day7Measured = launchpads.reduce((sum, item) => sum + item.day7.observed, 0);
  const day30Measured = launchpads.reduce((sum, item) => sum + item.day30.observed, 0);

  return (
    <main className="page">
      <header className="header"><div className="brand">SolSurvival<span>LAUNCHPAD SURVIVAL · SOLANA</span></div><div className="source-pill"><i /> COINGECKO ONCHAIN</div></header>
      <section className="hero"><p className="eyebrow">A DAILY COHORT TRACKER</p><h1>Which launch venues keep tokens liquid?</h1><p>Follow recently created Solana token pools and compare the share still above $10,000 liquidity at day 7 and day 30. A missing observation stays missing — and every rate shows its sample coverage.</p></section>
      {error && <div className="error" role="alert">{error}{error.toLowerCase().includes("supabase") || error.toLowerCase().includes("configure") ? " Set the server-only variables and apply supabase/schema.sql." : ""}</div>}
      <div className="data-ribbon"><span>Tracked tokens <strong>{data?.summary?.trackedTokens ?? "—"}</strong></span><span>·</span><span>Day 7 measured <strong>{day7Measured || "—"}</strong></span><span>·</span><span>Day 30 measured <strong>{day30Measured || "—"}</strong></span><span>·</span><span className="pending">Last collection <strong>{data?.lastCollectedAt ? date(data.lastCollectedAt) : "not yet run"}</strong></span></div>
      <section className="cards">
        {[{ day: 7, title: "Day 7 · Liquidity survival", items: launchpads }, { day: 30, title: "Day 30 · Liquidity survival", items: launchpads }].map(({ day, title, items }) => <article className="panel" key={day}>
          <div className="panel-head"><div><h2>{title}</h2><p>Share of tokens with a measured reserve of at least $10,000. Rates use measured reserves; coverage shows the observed sample.</p></div><span>{items.length ? `${items.length} venues` : "Waiting for data"}</span></div>
          {loading ? <div className="empty-state">Loading stored snapshots…</div> : error ? <div className="empty-state">Data store is not configured yet.</div> : items.length ? <div className="bar-list">{items.slice(0, 7).map((item) => {
            const metric = item[`day${day}`];
            const rate = metric.survivalRate;
            return <div key={item.name}><div className="bar-row"><span className="bar-label" title={item.name}>{item.name}</span><div className="bar-track" aria-label={`${rate === null ? "No measurement" : `${rate}% survival`}`}><div className="bar-fill" style={{ width: `${rate ?? 0}%` }} /></div><span className="bar-value">{rate === null ? "—" : `${rate}%`}</span></div><p className="coverage">{metric.observed} snapshots · {metric.liquidityMeasured} liquidity values / {metric.eligible} age-eligible · {metric.coverageRate === null ? "no coverage" : `${metric.coverageRate}% coverage`}</p></div>;
          })}</div> : <div className="empty-state">Belum ada snapshot yang cukup matang. The collector must run daily; day 7 and day 30 metrics appear only after those cohorts mature.</div>}
        </article>)}
      </section>
      <section className="panel table-panel"><div className="panel-head"><div><h2>Recently tracked pools</h2><p>Newest observed token pools; reserve and age are provider-reported.</p></div><span>{latest.length} rows</span></div>
        {loading ? <div className="empty-state">Loading the latest daily snapshot…</div> : error ? <div className="empty-state">The dashboard needs its CoinGecko and Supabase server settings.</div> : latest.length ? <div className="table-wrap"><table className="table"><thead><tr><th>TOKEN</th><th>VENUE LABEL</th><th>POOL CREATED</th><th>AGE</th><th>LIQUIDITY</th><th>STATUS</th></tr></thead><tbody>{latest.map((item) => <tr key={item.token_address}><td className="token-name">{item.token_name || item.token_symbol || "Unknown token"}<small>{item.token_symbol} · {item.token_address.slice(0, 6)}…{item.token_address.slice(-5)}</small></td><td>{item.dex_name}</td><td>{date(item.pool_created_at)}</td><td>{ageLabel(item.ageDays)}</td><td>{money(item.liquidity_usd)}</td><td><span className={`status ${item.statusClass}`}>{item.status}</span></td></tr>)}</tbody></table></div> : <div className="empty-state">No snapshot has been collected yet. The daily job records new pools when deployed and configured.</div>}
      </section>
      <p className="note"><strong>Data honesty:</strong> day-7/day-30 liquidity requires an actual snapshot near that age. OHLCV is price history, not historical liquidity. Venue names come from CoinGecko DEX metadata and are not independently verified launchpad attribution. This is an early descriptive sample, not evidence of predictive skill.</p>
      <footer className="footer"><strong>Powered by CoinGecko API</strong><p>SolSurvival reports observations, not endorsements. An absent token is not counted as dead or alive; coverage is displayed for every survival rate.</p></footer>
    </main>
  );
}
