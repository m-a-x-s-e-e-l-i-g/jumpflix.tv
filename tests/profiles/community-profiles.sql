-- Run against a local Supabase database after applying the migrations.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
    ('10000000-0000-4000-8000-000000000001'),
    ('10000000-0000-4000-8000-000000000002');

insert into public.media_items (id, slug, type, title) values
    (-101, 'profile-test-film', 'movie', 'Test film'),
    (-102, 'profile-test-series', 'series', 'Test series');

insert into public.profile_lists (id, user_id, title, is_public) values
    ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Public films', true),
    ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Private films', false);

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

insert into public.profile_list_items (list_id, media_id) values
    ('20000000-0000-4000-8000-000000000001', -101),
    ('20000000-0000-4000-8000-000000000002', -101);
insert into public.profile_favorites (user_id, slot, media_id) values
    ('10000000-0000-4000-8000-000000000001', 1, -101);

do $$
begin
    begin
        insert into public.profile_favorites (user_id, slot, media_id)
        values (auth.uid(), 2, -102);
        raise exception 'A series was accepted as a favorite';
    exception when insufficient_privilege then null;
    end;
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

do $$
begin
    if exists (select 1 from public.profile_lists where id = '20000000-0000-4000-8000-000000000002')
        or exists (select 1 from public.profile_list_items where list_id = '20000000-0000-4000-8000-000000000002') then
        raise exception 'A private list or its contents were visible to another member';
    end if;
    begin
        insert into public.profile_list_items (list_id, media_id)
        values ('20000000-0000-4000-8000-000000000001', -102);
        raise exception 'Another member added an item to a public list';
    exception when insufficient_privilege then null;
    end;
    begin
        perform evidence from public.profile_claims;
        raise exception 'A member could read private claim evidence';
    exception when insufficient_privilege then null;
    end;
end;
$$;

set local role anon;
set local request.jwt.claim.sub = '';

do $$
begin
    if not exists (select 1 from public.profile_list_items where list_id = '20000000-0000-4000-8000-000000000001')
        or not exists (select 1 from public.profile_favorites where media_id = -101) then
        raise exception 'A visitor could not read public profile picks';
    end if;
    if exists (select 1 from public.profile_list_items where list_id = '20000000-0000-4000-8000-000000000002') then
        raise exception 'A visitor could read a private list item';
    end if;
end;
$$;

set local role service_role;

insert into public.profile_claims (person_slug, person_name, user_id, evidence, status) values
    ('profile-test-alias', 'Test Alias', '10000000-0000-4000-8000-000000000001', 'Fixture evidence one', 'approved'),
    ('profile-test-person', 'Test Person', '10000000-0000-4000-8000-000000000002', 'Fixture evidence two', 'approved');

do $$
begin
    begin
        insert into public.profile_claims (person_slug, person_name, user_id, evidence, status)
        values ('profile-test-person', 'Test Person', '10000000-0000-4000-8000-000000000001', 'Fixture evidence three', 'approved');
        raise exception 'Two accounts were verified for the same credits';
    exception when unique_violation then null;
    end;
    begin
        insert into public.profile_claims (person_slug, person_name, user_id, evidence, status)
        values ('profile-test-extra', 'Test Extra', '10000000-0000-4000-8000-000000000001', 'Fixture evidence four', 'approved');
        raise exception 'One account was verified for two credits pages';
    exception when unique_violation then null;
    end;
end;
$$;

select public.move_profile_claims('profile-test-alias', 'profile-test-renamed', 'Test Renamed');

do $$
begin
    if not exists (
        select 1 from public.profile_claims where person_slug = 'profile-test-renamed'
        and user_id = '10000000-0000-4000-8000-000000000001' and status = 'approved'
    ) then
        raise exception 'Renaming verified credits lost the approved link';
    end if;
end;
$$;

select public.move_profile_claims('profile-test-renamed', 'profile-test-person', 'Test Person');

do $$
begin
    if exists (select 1 from public.profile_claims where person_slug in ('profile-test-alias', 'profile-test-renamed')) or (
        select count(*) from public.profile_claims where person_slug = 'profile-test-person' and status = 'pending'
    ) <> 1 or not exists (
        select 1 from public.profile_claims where person_slug = 'profile-test-person' and status = 'approved'
        and user_id = '10000000-0000-4000-8000-000000000002'
    ) then
        raise exception 'A merged claim displaced the verified owner or lost the conflicting claim';
    end if;
end;
$$;

rollback;
