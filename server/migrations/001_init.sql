create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create unique index users_email_lower_unique on users (lower(email));

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index sessions_user_id_idx on sessions(user_id);
create index sessions_expires_at_idx on sessions(expires_at);

create table worlds (
  user_id uuid not null references users(id) on delete cascade,
  id text not null,
  name text not null,
  seed text not null,
  season_year integer not null,
  current_week integer not null,
  club_count integer not null,
  revision integer not null default 1,

  -- Exact bytes served and stored (gzip). Used for transport integrity.
  state bytea not null,
  content_sha256 text not null,

  -- SHA-256 of the uncompressed JSON bytes. Used for payload integrity.
  state_sha256 text not null,

  -- One previous snapshot, used only for explicit recovery.
  previous_state bytea,
  previous_content_sha256 text,
  previous_state_sha256 text,

  size_bytes integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index worlds_user_updated_idx on worlds(user_id, updated_at desc);
