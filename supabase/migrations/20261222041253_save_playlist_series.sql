-- Keep the existing movie and legacy submission RPC unchanged. A missing migration
-- must fail the new save instead of silently discarding its nested episode rows.
create function public.save_playlist_series(entry jsonb, submission_id uuid, seasons jsonb)
returns table (id bigint, slug text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
    saved record;
begin
    if entry->>'type' is distinct from 'series' or coalesce(jsonb_array_length(seasons), 0) = 0
       or exists (
           select 1 from jsonb_array_elements(seasons) s
           where coalesce(jsonb_array_length(s->'episodes'), 0) = 0
       ) then
        raise exception 'Every season must have at least one episode.';
    end if;

    select * into strict saved from public.save_catalog_entry(entry, submission_id, seasons);

    insert into public.series_episodes (season_id, episode_number, video_id, title, thumbnail, published_at)
    select created.id, ep.episode_number, ep.video_id, ep.title, ep.thumbnail, ep.published_at
    from jsonb_to_recordset(saved.created_seasons) as created(id bigint, season_number integer)
    join jsonb_to_recordset(seasons) as draft(season_number integer, episodes jsonb)
        using (season_number)
    cross join lateral jsonb_to_recordset(draft.episodes) as ep(
        episode_number integer, video_id text, title text, thumbnail text, published_at timestamptz
    );

    return query select saved.id, saved.slug;
end;
$$;

revoke execute on function public.save_playlist_series(jsonb, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_playlist_series(jsonb, uuid, jsonb) to service_role;
