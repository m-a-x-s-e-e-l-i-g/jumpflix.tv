create view public.catalog_community_ranks with (security_invoker = true) as
with rating_totals as (
    select media_id, count(*) as votes, sum(rating) as total
    from public.ratings
    group by media_id
), baseline as (
    select coalesce(sum(total) / nullif(sum(votes), 0), 5.5) as average
    from rating_totals
), completed_watches as (
    select
        case when media_type = 'movie' then 'movie' else 'series' end as title_type,
        case when media_type = 'movie'
            then substring(media_id from '^(?:autoplay:)?movie:([0-9]+)(?::|$)')
            else substring(media_id from '^(?:autoplay:)?series:([0-9]+)(?::|$)')
        end as title_id,
        case when media_type in ('movie', 'series') then substring(media_id from '^([0-9]+)$') end as legacy_id,
        user_id
    from public.watch_history
    where status = 'active' and is_watched
), watch_counts as (
    select title_type,
        coalesce(title_id, legacy_id) as media_id,
        count(distinct user_id) as watches
    from completed_watches
    where coalesce(title_id, legacy_id) is not null
    group by 1, 2
), favourite_counts as (
    select coalesce(f.media_id, s.series_id) as media_id, count(distinct f.user_id) as favourites
    from public.profile_favorites f
    left join public.series_episodes e on e.id = f.episode_id
    left join public.series_seasons s on s.id = e.season_id
    group by 1
), inputs as (
    select m.id, m.title,
        coalesce(r.votes, 0) as votes, coalesce(r.total, 0) as rating_total,
        coalesce(w.watches, 0) as watches, coalesce(f.favourites, 0) as favourites
    from public.media_items m
    left join rating_totals r on r.media_id = m.id
    left join watch_counts w on w.media_id = m.id::text and w.title_type = m.type::text
    left join favourite_counts f on f.media_id = m.id
), scored as (
    select id, title, votes, case when votes + watches + favourites = 0 then 0 else
        (rating_total + 5 * baseline.average) / (votes + 5)
        + 0.20 * favourites / (favourites + 2)
        + 0.10 * watches / (watches + 10)
    end as score
    from inputs cross join baseline
)
select id as media_id, row_number() over (order by score desc, votes desc, title, id) as community_rank
from scored;

revoke all on public.catalog_community_ranks from public, anon, authenticated;
grant select on public.catalog_community_ranks to service_role;
