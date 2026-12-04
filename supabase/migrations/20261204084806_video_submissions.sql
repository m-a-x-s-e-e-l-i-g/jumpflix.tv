create table public.video_submissions (
    id uuid primary key default gen_random_uuid(),
    title text check (char_length(btrim(title)) between 1 and 160),
    source text check (char_length(btrim(source)) between 1 and 400),
    status text not null default 'pending' check (status in ('pending', 'added', 'declined')),
    created_at timestamptz not null default now(),
    check (title is not null or source is not null),
    check (status <> 'added' or title is not null)
);

create index video_submissions_queue_idx
    on public.video_submissions (status, created_at desc, id desc);

create unique index video_submissions_active_idx
    on public.video_submissions (lower(coalesce(title, '')), coalesce(source, ''))
    where status <> 'declined';

alter table public.video_submissions enable row level security;
revoke all on public.video_submissions from public, anon, authenticated;
grant select, insert, update on public.video_submissions to service_role;
