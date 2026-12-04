alter table public.video_submissions add column source_key text;

create unique index video_submissions_active_source_idx
    on public.video_submissions (source_key)
    where status <> 'declined' and source_key is not null;
