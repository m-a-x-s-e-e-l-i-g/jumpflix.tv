create table public.profile_favorites (
    user_id uuid not null references auth.users(id) on delete cascade,
    slot smallint not null check (slot between 1 and 4),
    media_id bigint not null references public.media_items(id) on delete cascade,
    primary key (user_id, slot),
    unique (user_id, media_id)
);

create table public.profile_lists (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    title text not null check (char_length(btrim(title)) between 1 and 80),
    is_public boolean not null default true,
    created_at timestamptz not null default now()
);

create table public.profile_list_items (
    list_id uuid not null references public.profile_lists(id) on delete cascade,
    media_id bigint not null references public.media_items(id) on delete cascade,
    added_at timestamptz not null default now(),
    primary key (list_id, media_id)
);

-- Catalog people are derived from credits and may have no Instagram metadata row.
create table public.profile_claims (
    id uuid primary key default gen_random_uuid(),
    person_slug text not null check (person_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    person_name text not null,
    user_id uuid not null references auth.users(id) on delete cascade,
    evidence text not null check (char_length(btrim(evidence)) between 10 and 1000),
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    created_at timestamptz not null default now(),
    unique (person_slug, user_id)
);

create unique index profile_claims_approved_person_idx on public.profile_claims(person_slug) where status = 'approved';
create index profile_claims_user_idx on public.profile_claims(user_id);
create index profile_claims_review_idx on public.profile_claims(status, created_at);
create index profile_lists_user_idx on public.profile_lists(user_id, created_at);
create index profile_list_items_media_idx on public.profile_list_items(media_id);
create index profile_favorites_media_idx on public.profile_favorites(media_id);

alter table public.profile_favorites enable row level security;
alter table public.profile_lists enable row level security;
alter table public.profile_list_items enable row level security;
alter table public.profile_claims enable row level security;

revoke all on public.profile_favorites, public.profile_lists, public.profile_list_items, public.profile_claims
    from public, anon, authenticated;
grant select on public.profile_favorites, public.profile_lists, public.profile_list_items to anon, authenticated;
grant insert, delete on public.profile_favorites, public.profile_lists, public.profile_list_items to authenticated;
grant update on public.profile_favorites to authenticated;
grant update (title, is_public) on public.profile_lists to authenticated;
grant select, insert, update, delete on public.profile_claims to service_role;

create policy "Favorites are public" on public.profile_favorites
    for select to anon, authenticated using (true);
create policy "Owners add film favorites" on public.profile_favorites
    for insert to authenticated with check (
        user_id = (select auth.uid())
        and exists (select 1 from public.media_items where id = media_id and type = 'movie')
    );
create policy "Owners replace film favorites" on public.profile_favorites
    for update to authenticated using (user_id = (select auth.uid())) with check (
        user_id = (select auth.uid())
        and exists (select 1 from public.media_items where id = media_id and type = 'movie')
    );
create policy "Owners remove favorites" on public.profile_favorites
    for delete to authenticated using (user_id = (select auth.uid()));

create policy "Read visible lists" on public.profile_lists
    for select to anon, authenticated using (is_public or user_id = (select auth.uid()));
create policy "Owners create lists" on public.profile_lists
    for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Owners update lists" on public.profile_lists
    for update to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Owners delete lists" on public.profile_lists
    for delete to authenticated using (user_id = (select auth.uid()));

create policy "Read items in visible lists" on public.profile_list_items
    for select to anon, authenticated using (
        exists (select 1 from public.profile_lists where id = list_id)
    );
create policy "Owners add list items" on public.profile_list_items
    for insert to authenticated with check (
        exists (
            select 1 from public.profile_lists where id = list_id and user_id = (select auth.uid())
        )
    );
create policy "Owners remove list items" on public.profile_list_items
    for delete to authenticated using (
        exists (
            select 1 from public.profile_lists where id = list_id and user_id = (select auth.uid())
        )
    );

-- A catalog merge carries claims to the surviving credits. A second verified
-- owner must go through review again before any link can change hands.
create function public.move_profile_claims(from_slug text, to_slug text, new_name text)
returns void
language sql
security invoker
set search_path = ''
as $$
    with moved as (
        delete from public.profile_claims
        where person_slug = from_slug and from_slug <> to_slug
        returning user_id, evidence, status, created_at
    )
    insert into public.profile_claims as target
        (person_slug, person_name, user_id, evidence, status, created_at)
    select to_slug, new_name, source.user_id, source.evidence,
        case when source.status = 'approved' and exists (
            select 1 from public.profile_claims as existing
            where existing.person_slug = to_slug and existing.status = 'approved'
                and existing.user_id <> source.user_id
        ) then 'pending' else source.status end,
        source.created_at
    from moved as source
    on conflict (person_slug, user_id) do update
        set status = excluded.status, evidence = excluded.evidence, person_name = excluded.person_name
        where (excluded.status = 'approved' and target.status <> 'approved')
            or (excluded.status = 'pending' and target.status = 'rejected');
$$;

revoke all on function public.move_profile_claims(text, text, text) from public, anon, authenticated;
grant execute on function public.move_profile_claims(text, text, text) to service_role;
