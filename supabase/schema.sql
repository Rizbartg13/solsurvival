create table if not exists public.launch_snapshots (
  snapshot_date date not null,
  token_address text not null,
  token_name text not null default '',
  token_symbol text not null default '',
  pool_address text not null,
  dex_name text not null default 'Unknown venue',
  pool_created_at timestamptz,
  liquidity_usd numeric,
  price_usd numeric,
  volume_24h_usd numeric,
  launch_price_usd numeric,
  data_source text not null default 'CoinGecko Onchain',
  inserted_at timestamptz not null default now(),
  primary key (snapshot_date, token_address)
);

create index if not exists launch_snapshots_token_date_idx
  on public.launch_snapshots (token_address, snapshot_date asc);
create index if not exists launch_snapshots_created_idx
  on public.launch_snapshots (pool_created_at desc);

alter table public.launch_snapshots enable row level security;
revoke all on public.launch_snapshots from anon, authenticated;
grant select, insert, update, delete on public.launch_snapshots to service_role;



create table if not exists public.tracked_pools (
  token_address text primary key,
  token_name text not null default '',
  token_symbol text not null default '',
  pool_address text not null unique,
  dex_name text not null default 'Unknown venue',
  pool_created_at timestamptz not null,
  first_seen_at timestamptz not null default now()
);

create index if not exists tracked_pools_created_idx
  on public.tracked_pools (pool_created_at asc);

alter table public.tracked_pools enable row level security;
revoke all on public.tracked_pools from anon, authenticated;
grant select, insert, update, delete on public.tracked_pools to service_role;
