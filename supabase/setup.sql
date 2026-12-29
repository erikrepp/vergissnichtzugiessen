-- VergissNichtZuGießen: Datenbank einrichten
-- Einmal komplett im Supabase SQL Editor einfügen und auf "Run" klicken.
--
-- Schutz vor Fremden:
--   * Das erste Konto legt den Haushalt an. Danach klappt eine Registrierung
--     nur noch mit einem gültigen Einladungslink (einmalig, 7 Tage gültig).
--   * Jede Tabelle und der Foto-Speicher sind auf den eigenen Haushalt begrenzt.
--   * Fotos: nur JPEG, höchstens 1 MB pro Datei.

begin;

create schema if not exists privat;

-- Tabellen ------------------------------------------------------------------

create table public.haushalte (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  erstellt_am timestamptz not null default now()
);

create table public.mitglieder (
  user_id uuid primary key references auth.users (id) on delete cascade,
  haushalt_id uuid not null references public.haushalte (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  erstellt_am timestamptz not null default now()
);
create index on public.mitglieder (haushalt_id);

-- Liefert den Haushalt der angemeldeten Person.
create function privat.mein_haushalt() returns uuid
language sql stable security definer set search_path = ''
as $$ select haushalt_id from public.mitglieder where user_id = auth.uid() $$;

create table public.einladungen (
  code text primary key default replace(gen_random_uuid()::text, '-', ''),
  haushalt_id uuid not null default privat.mein_haushalt()
    references public.haushalte (id) on delete cascade,
  erstellt_am timestamptz not null default now(),
  gueltig_bis timestamptz not null default now() + interval '7 days',
  benutzt_am timestamptz
);

create table public.pflanzen (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null default privat.mein_haushalt()
    references public.haushalte (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  standort text not null default '' check (char_length(standort) <= 60),
  beschreibung text not null default '' check (char_length(beschreibung) <= 2000),
  foto text check (char_length(foto) <= 200),
  intervall int not null default 1 check (intervall between 1 and 60),
  einheit text not null default 'wochen' check (einheit in ('tage', 'wochen')),
  farbe int not null default 0 check (farbe between 0 and 7),
  start date not null default current_date,
  erstellt_am timestamptz not null default now(),
  unique (id, haushalt_id)
);
create index on public.pflanzen (haushalt_id);

create table public.giessungen (
  id uuid primary key default gen_random_uuid(),
  pflanze_id uuid not null,
  haushalt_id uuid not null default privat.mein_haushalt(),
  datum date not null default current_date,
  von uuid default auth.uid() references auth.users (id) on delete set null,
  erstellt_am timestamptz not null default now(),
  unique (pflanze_id, datum),
  foreign key (pflanze_id, haushalt_id)
    references public.pflanzen (id, haushalt_id) on delete cascade
);
create index on public.giessungen (haushalt_id, datum);

-- Registrierung: nur das erste Konto oder mit Einladung -----------------------

create function privat.neues_konto() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), 'Mitglied'), 40);
  v_code text := new.raw_user_meta_data ->> 'einladung';
  v_haushalt uuid;
begin
  perform pg_advisory_xact_lock(4711);

  if not exists (select 1 from public.haushalte) then
    insert into public.haushalte (name)
    values (left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'haushalt'), ''), 'Unser Zuhause'), 60))
    returning id into v_haushalt;
  else
    update public.einladungen set benutzt_am = now()
    where code = v_code and benutzt_am is null and gueltig_bis > now()
    returning haushalt_id into v_haushalt;
    if v_haushalt is null then
      raise exception 'Registrierung nur mit gueltiger Einladung';
    end if;
  end if;

  insert into public.mitglieder (user_id, haushalt_id, name) values (new.id, v_haushalt, v_name);
  return new;
end $$;

create trigger neues_konto after insert on auth.users
  for each row execute function privat.neues_konto();

-- Sagt der Anmeldeseite, ob ein Einladungslink noch gilt.
create function public.einladung_info(p_code text default null) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'offen', not exists (select 1 from public.haushalte),
    'haushalt', (select h.name from public.einladungen e join public.haushalte h on h.id = e.haushalt_id
                 where e.code = p_code and e.benutzt_am is null and e.gueltig_bis > now()))
$$;

-- Zugriffsregeln ------------------------------------------------------------

alter table public.haushalte   enable row level security;
alter table public.mitglieder  enable row level security;
alter table public.einladungen enable row level security;
alter table public.pflanzen    enable row level security;
alter table public.giessungen  enable row level security;

create policy "eigener Haushalt lesen" on public.haushalte for select to authenticated
  using (id = (select privat.mein_haushalt()));
create policy "eigener Haushalt umbenennen" on public.haushalte for update to authenticated
  using (id = (select privat.mein_haushalt())) with check (id = (select privat.mein_haushalt()));

create policy "Mitglieder lesen" on public.mitglieder for select to authenticated
  using (haushalt_id = (select privat.mein_haushalt()));
create policy "eigenen Namen aendern" on public.mitglieder for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Einladungen lesen" on public.einladungen for select to authenticated
  using (haushalt_id = (select privat.mein_haushalt()));
create policy "Einladungen anlegen" on public.einladungen for insert to authenticated
  with check (haushalt_id = (select privat.mein_haushalt()));
create policy "Einladungen loeschen" on public.einladungen for delete to authenticated
  using (haushalt_id = (select privat.mein_haushalt()));

create policy "Pflanzen des Haushalts" on public.pflanzen for all to authenticated
  using (haushalt_id = (select privat.mein_haushalt()))
  with check (haushalt_id = (select privat.mein_haushalt()));

create policy "Giessungen lesen" on public.giessungen for select to authenticated
  using (haushalt_id = (select privat.mein_haushalt()));
create policy "Giessungen eintragen" on public.giessungen for insert to authenticated
  with check (haushalt_id = (select privat.mein_haushalt()) and datum <= current_date + 1);
create policy "Giessungen loeschen" on public.giessungen for delete to authenticated
  using (haushalt_id = (select privat.mein_haushalt()));

-- Rechte: zuerst alles entziehen, dann nur das Nötige erlauben -----------------

revoke all on public.haushalte, public.mitglieder, public.einladungen, public.pflanzen, public.giessungen
  from anon, authenticated;

grant select, update (name) on public.haushalte to authenticated;
grant select, update (name) on public.mitglieder to authenticated;
grant select, insert (haushalt_id), delete on public.einladungen to authenticated;
grant select, delete,
  insert (name, standort, beschreibung, foto, intervall, einheit, farbe, start),
  update (name, standort, beschreibung, foto, intervall, einheit, farbe, start)
  on public.pflanzen to authenticated;
grant select, insert (pflanze_id, datum), delete on public.giessungen to authenticated;

revoke all on function privat.mein_haushalt(), privat.neues_konto() from public;
revoke all on function public.einladung_info(text) from public;
grant usage on schema privat to authenticated;
grant execute on function privat.mein_haushalt() to authenticated;
grant execute on function public.einladung_info(text) to anon, authenticated;

-- Foto-Speicher ---------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pflanzenfotos', 'pflanzenfotos', false, 1048576, array['image/jpeg']);

create policy "Fotos des Haushalts lesen" on storage.objects for select to authenticated
  using (bucket_id = 'pflanzenfotos' and (storage.foldername(name))[1] = (select privat.mein_haushalt())::text);
create policy "Fotos des Haushalts hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'pflanzenfotos' and (storage.foldername(name))[1] = (select privat.mein_haushalt())::text);
create policy "Fotos des Haushalts loeschen" on storage.objects for delete to authenticated
  using (bucket_id = 'pflanzenfotos' and (storage.foldername(name))[1] = (select privat.mein_haushalt())::text);

-- Änderungen live an beide Geräte schicken ---------------------------------------

alter publication supabase_realtime add table public.pflanzen, public.giessungen, public.mitglieder, public.haushalte;

commit;
