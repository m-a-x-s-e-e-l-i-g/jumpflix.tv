import { error, redirect } from '@sveltejs/kit';
import { localizeHref } from '$lib/paraglide/runtime';
import { resolveMemberProfile } from '$lib/server/person-profiles';
import { createSupabaseServiceClient } from '$lib/server/supabaseClient';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' });
	const profile = await resolveMemberProfile(createSupabaseServiceClient(), params.userId);
	if (!profile) error(404, 'Member not found');
	redirect(307, localizeHref(`/profile/${profile.profileKey}/stats`) + url.search);
};
