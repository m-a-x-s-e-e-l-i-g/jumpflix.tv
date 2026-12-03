alter table public.profile_favorites
    alter column media_id drop not null,
    add column episode_id bigint references public.series_episodes(id) on delete cascade,
    add constraint profile_favorites_one_title check (num_nonnulls(media_id, episode_id) = 1),
    add unique (user_id, episode_id);

create index profile_favorites_episode_idx on public.profile_favorites(episode_id);

alter policy "Owners add film favorites" on public.profile_favorites
    with check (
        user_id = (select auth.uid())
        and (episode_id is not null or exists (
            select 1 from public.media_items where id = media_id and type = 'movie'
        ))
    );

alter policy "Owners replace film favorites" on public.profile_favorites
    with check (
        user_id = (select auth.uid())
        and (episode_id is not null or exists (
            select 1 from public.media_items where id = media_id and type = 'movie'
        ))
    );
