-- Schema for the CrystalDex Pokédex data stored in Supabase.
-- Run this in the Supabase SQL editor (or via the CLI) before the first sync.

create table if not exists public.pokemon (
  name             text primary key,
  region           text not null default '',
  type_1           text not null default '',
  type_2           text not null default '',
  hp               integer not null,
  attack           integer not null,
  defense          integer not null,
  special_attack   integer not null,
  special_defense  integer not null,
  speed            integer not null,
  front_sprite     text not null,
  back_sprite      text not null,
  shiny_color_1    text,
  shiny_color_2    text,
  -- git blob SHAs used to detect when a source file has been edited.
  stats_sha        text,
  evos_sha         text,
  front_sha        text,
  back_sha         text,
  updated_at       timestamptz not null default now()
);

create table if not exists public.evolutions (
  id            bigint generated always as identity primary key,
  pokemon_name  text not null references public.pokemon(name) on delete cascade,
  method        text not null,
  level         integer,
  item          text,
  condition     text,
  to_name       text not null,
  to_region     text not null default ''
);

-- The old `moves` table stored one learnset row per Pokémon. It is replaced by
-- a shared move catalog (`moves`) plus a `pokemon_moves` junction table.
-- WARNING: this drops the previous learnset data; re-run a sync to repopulate.
drop table if exists public.moves cascade;

-- Shared move catalog: one row per move, referenced by many Pokémon.
create table if not exists public.moves (
  key       text primary key,
  name      text not null,
  description text not null default '',
  power     integer not null default 0,
  type      text not null default '',
  category  text not null default '',   -- physical | special | status
  accuracy  integer not null default 0,
  pp        integer not null default 0
);

alter table public.moves
  add column if not exists description text not null default '';

-- Move targeting (lowercased MOVE_TARGET_* suffix, e.g. selected, both_foes,
-- all_others) and flags (lowercased MOVEFLAG_* suffixes, e.g. contact, punch).
alter table public.moves
  add column if not exists target text not null default 'selected';

alter table public.moves
  add column if not exists flags text[] not null default '{}';

alter table public.pokemon
  add column if not exists type_1 text not null default '';

alter table public.pokemon
  add column if not exists type_2 text not null default '';

-- Learnset: many-to-many link between Pokémon and moves, with the level learned.
create table if not exists public.pokemon_moves (
  id            bigint generated always as identity primary key,
  pokemon_name  text not null references public.pokemon(name) on delete cascade,
  move_key      text not null references public.moves(key) on delete cascade,
  level         integer not null
);

-- TM/HM learnset: which moves a Pokémon can learn from TMs/HMs (and tutors).
-- `label` is the TM/HM number (e.g. TM37, HM07); tutor moves have an empty label.
create table if not exists public.pokemon_tmhm (
  id            bigint generated always as identity primary key,
  pokemon_name  text not null references public.pokemon(name) on delete cascade,
  move_key      text not null references public.moves(key) on delete cascade,
  label         text not null default '',
  sort          integer not null default 0
);

-- Egg moves: moves a Pokémon can learn from breeding. Base-species egg moves
-- are copied to every evolved form during sync.
create table if not exists public.pokemon_egg_moves (
  id            bigint generated always as identity primary key,
  pokemon_name  text not null references public.pokemon(name) on delete cascade,
  move_key      text not null references public.moves(key) on delete cascade
);

-- Wild encounter rows for location pages and pokemon detail encounter lists.
create table if not exists public.location_encounters (
  id             bigint generated always as identity primary key,
  region         text not null,
  route          text not null,
  method         text not null check (method in ('grass', 'water', 'fishing')),
  rod            text check (rod in ('old', 'good', 'super')),
  time           text check (time in ('morn', 'day', 'nite')),
  pokemon_name   text not null references public.pokemon(name) on delete cascade,
  pokemon_region text not null default '',
  rate           integer not null check (rate >= 0)
);

alter table public.location_encounters
  add column if not exists rod text;

alter table public.location_encounters
  drop constraint if exists location_encounters_method_check;

alter table public.location_encounters
  add constraint location_encounters_method_check
  check (method in ('grass', 'water', 'fishing', 'fixed', 'headbutt', 'rocksmash'));

-- Headbutt tree kind: common trees use a tree set's first table, rare trees
-- its second. Only set for method = 'headbutt'.
alter table public.location_encounters
  add column if not exists tree text;

alter table public.location_encounters
  drop constraint if exists location_encounters_tree_check;

alter table public.location_encounters
  add constraint location_encounters_tree_check
  check (tree is null or tree in ('common', 'rare'));

alter table public.location_encounters
  drop constraint if exists location_encounters_rod_check;

alter table public.location_encounters
  add constraint location_encounters_rod_check
  check (rod is null or rod in ('old', 'good', 'super'));

-- Ability catalog: one row per ability, referenced by many Pokémon.
create table if not exists public.abilities (
  id          bigint generated always as identity primary key,
  name        text not null unique,
  description text not null default ''
);

-- Species ability slots: ability_id is ability 1, ability_2_id is ability 2,
-- hidden_ability_id is the Hidden ability. Empty slots are null.
alter table public.pokemon
  add column if not exists ability_id bigint references public.abilities(id) on delete set null;

alter table public.pokemon
  add column if not exists ability_2_id bigint references public.abilities(id) on delete set null;

alter table public.pokemon
  add column if not exists hidden_ability_id bigint references public.abilities(id) on delete set null;

alter table public.pokemon
  add column if not exists shiny_color_1 text;

alter table public.pokemon
  add column if not exists shiny_color_2 text;

-- Item catalog: one row per (regular-pocket) item, referenced by Pokémon held
-- item slots and evolution triggers.
create table if not exists public.items (
  key         text primary key,
  name        text not null,
  description text not null default ''
);

alter table public.items
  add column if not exists icon_url text;

-- Wild held items: slot 1 is held 37.5% of the time, slot 2 is held 12.5% of
-- the time. NO_ITEM slots are stored as null.
alter table public.pokemon
  add column if not exists held_item_1 text references public.items(key) on delete set null;

alter table public.pokemon
  add column if not exists held_item_2 text references public.items(key) on delete set null;

-- Trainers parsed from data/trainers/parties.asm. Teams are stored as jsonb
-- (mons with level offsets, items, moves, DVs/EVs); class defaults used for
-- stat calculation are denormalised onto each row. `locations` is a list of
-- { region, route } map tokens where the trainer is fought.
create table if not exists public.trainers (
  key          text primary key,        -- <CLASS>/<ID>, e.g. YOUNGSTER/JOEY
  sort         integer not null default 0,
  class_key    text not null,
  class_name   text not null,
  name         text not null,
  double       boolean not null default false,
  category     text not null check (category in ('gym', 'elite_four', 'dungeon', 'route', 'battle_tower')),
  region       text not null default '',
  locations    jsonb not null default '[]',
  pic_url      text,
  sprite_url   text,                    -- palette-tinted overworld sprite (PNG data URL)
  group_key    text not null,           -- key of the primary variant (own key if none)
  variant      jsonb,                   -- { label, minBadges, maxBadges, order }
  class_items  text[] not null default '{}',
  base_reward  integer not null default 0,
  class_dvs    jsonb not null,
  ev_tier      integer not null default 0,
  ev_shape     integer not null default 0,
  normal_team  jsonb not null,
  hard_team    jsonb
);

-- Keeps databases created from an earlier version of this table up to date.
alter table public.trainers add column if not exists sprite_url text;
alter table public.trainers add column if not exists group_key text not null default '';
alter table public.trainers add column if not exists variant jsonb;
alter table public.trainers drop constraint if exists trainers_category_check;
alter table public.trainers add constraint trainers_category_check
  check (category in ('gym', 'elite_four', 'dungeon', 'route', 'battle_tower'));

create index if not exists trainers_region_category_idx on public.trainers (region, category);

-- Small key/value store for tracking source-file SHAs between syncs.
create table if not exists public.sync_meta (
  key    text primary key,
  value  text
);

create index if not exists evolutions_pokemon_name_idx on public.evolutions (pokemon_name);
create index if not exists pokemon_moves_pokemon_name_idx on public.pokemon_moves (pokemon_name);
create index if not exists pokemon_moves_move_key_idx on public.pokemon_moves (move_key);
create index if not exists pokemon_tmhm_pokemon_name_idx on public.pokemon_tmhm (pokemon_name);
create index if not exists pokemon_tmhm_move_key_idx on public.pokemon_tmhm (move_key);
create index if not exists pokemon_egg_moves_pokemon_name_idx on public.pokemon_egg_moves (pokemon_name);
create index if not exists pokemon_egg_moves_move_key_idx on public.pokemon_egg_moves (move_key);
create index if not exists location_encounters_region_route_idx on public.location_encounters (region, route);
create index if not exists location_encounters_pokemon_name_idx on public.location_encounters (pokemon_name);
create index if not exists pokemon_ability_id_idx on public.pokemon (ability_id);
create index if not exists pokemon_ability_2_id_idx on public.pokemon (ability_2_id);
create index if not exists pokemon_hidden_ability_id_idx on public.pokemon (hidden_ability_id);
create index if not exists pokemon_held_item_1_idx on public.pokemon (held_item_1);
create index if not exists pokemon_held_item_2_idx on public.pokemon (held_item_2);

-- The API reads/writes with the service-role key, which bypasses RLS. Enabling
-- RLS with no public policies keeps the anon key from reading the tables.
alter table public.pokemon enable row level security;
alter table public.evolutions enable row level security;
alter table public.moves enable row level security;
alter table public.pokemon_moves enable row level security;
alter table public.pokemon_tmhm enable row level security;
alter table public.pokemon_egg_moves enable row level security;
alter table public.location_encounters enable row level security;
alter table public.abilities enable row level security;
alter table public.items enable row level security;
alter table public.trainers enable row level security;
alter table public.sync_meta enable row level security;

notify pgrst, 'reload schema';
