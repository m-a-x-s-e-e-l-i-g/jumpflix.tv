create table public.profile_match_reviews (
    user_id uuid not null references auth.users(id) on delete cascade,
    person_slug text not null,
    primary key (user_id, person_slug)
);

alter table public.profile_match_reviews enable row level security;
revoke all on public.profile_match_reviews from public, anon, authenticated;
grant select, insert on public.profile_match_reviews to service_role;

create function public.review_profile_match(
    target_user uuid, target_slug text, target_name text, match_evidence text, approve boolean
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
    insert into public.profile_match_reviews (user_id, person_slug)
    values (target_user, target_slug)
    on conflict do nothing;
    if not found then
        return false;
    end if;

    if approve then
        insert into public.profile_claims (user_id, person_slug, person_name, evidence, status)
        values (target_user, target_slug, target_name, match_evidence, 'approved');
    end if;

    return true;
end;
$$;

revoke all on function public.review_profile_match(uuid, text, text, text, boolean)
    from public, anon, authenticated;
grant execute on function public.review_profile_match(uuid, text, text, text, boolean)
    to service_role;
