create unique index profile_claims_approved_user_idx
    on public.profile_claims(user_id) where status = 'approved';
