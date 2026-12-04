alter table public.video_submissions
    drop constraint video_submissions_status_check,
    drop constraint video_submissions_check1,
    add column catalog_title text,
    add check (status in ('pending', 'approved', 'added', 'declined')),
    add check (status <> 'added' or coalesce(catalog_title, title) is not null);

create function public.save_catalog_entry(entry jsonb, submission_id uuid, seasons jsonb default '[]')
returns table (id bigint, slug text, created_seasons jsonb)
language plpgsql
security invoker
set search_path = ''
as $$
declare
    item public.media_items := jsonb_populate_record(null::public.media_items, entry);
    saved public.media_items;
begin
    if submission_id is not null then
        -- Claim the approved row for this save. Any catalog error rolls the update back.
        update public.video_submissions
        set status = 'added', catalog_title = item.title
        where video_submissions.id = submission_id and status = 'approved';

        if not found then
            raise exception 'This submission is no longer waiting to be added.' using errcode = 'P0002';
        end if;
    end if;

    insert into public.media_items (
        slug, type, title, description, year, thumbnail, blurhash, paid, provider, creators,
        starring, duration, video_id, vimeo_id, video_metadata, external_url, stream_url, trakt
    ) values (
        item.slug, item.type, item.title, item.description, item.year, item.thumbnail, item.blurhash,
        item.paid, item.provider, item.creators, item.starring, item.duration, item.video_id,
        item.vimeo_id, item.video_metadata, item.external_url, item.stream_url, item.trakt
    ) returning * into saved;

    with inserted as (
        insert into public.series_seasons (series_id, season_number, playlist_id, custom_name)
        select saved.id, season.season_number, season.playlist_id, season.custom_name
        from jsonb_to_recordset(seasons) as season(season_number integer, playlist_id text, custom_name text)
        returning series_seasons.id, series_seasons.season_number
    )
    select coalesce(jsonb_agg(inserted), '[]'::jsonb) into created_seasons from inserted;

    return query select saved.id, saved.slug, created_seasons;
end;
$$;

revoke execute on function public.save_catalog_entry(jsonb, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_catalog_entry(jsonb, uuid, jsonb) to service_role;
