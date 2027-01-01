import { json, error } from '@sveltejs/kit';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY } from '$app/env/public';
import { z } from 'zod';
import type { RequestHandler } from './$types';
import type { Database } from '$lib/supabase/types';
import { createSupabaseServiceClient } from '$lib/server/supabaseClient';
import { memberDetails, memberDisplayName } from '$lib/server/member-details';
import { communityStats } from '$lib/server/community-stats';
import { change, profileFields, visibleLists } from '$lib/server/mobile-community';
import { loadApprovedContributions } from '$lib/server/user-xp';
import { calculateUserXp } from '$lib/xp';

const privateResponse = (data: unknown) =>
	json(data, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Authorization' } });

// App requests never inherit an ambient browser session. All changes and list
// queries run as the caller, with the same row policies as the website.
async function caller(request: Request, owner: boolean) {
	const token = owner ? request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1] : null;
	if (owner && !token) error(401, 'Sign in again.');
	const client = createClient<Database>(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
		auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
		global: { headers: token ? { Authorization: 'Bearer ' + token } : {} }
	});
	const user = token ? (await client.auth.getUser(token)).data.user : null;
	if (owner && !user) error(401, 'Sign in again.');
	return { client, user, token };
}

export const GET: RequestHandler = async ({ url, request }) => {
	const key = url.searchParams.get('id');
	if (key === null) {
		const { overview, catalog, topContributors, topWatchedMedia, watchActivity } =
			await communityStats();
		return json(
			{
				members: overview.total_users,
				ratings: overview.ratings_count,
				reviews: overview.reviews_count,
				average: overview.average_rating,
				movies: catalog.movies,
				series: catalog.series,
				episodes: catalog.episodes,
				activity: watchActivity.map(({ day, active_users }) => ({ day, active: active_users })),
				leaders: topContributors.map(({ user_id, username, xp_total }) => ({
					id: user_id,
					name: username,
					points: xp_total
				})),
				top: topWatchedMedia.map(({ media_id, watchers, title }) => ({
					id: media_id,
					watchers,
					title
				}))
			},
			{ headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' } }
		);
	}
	const owner = key === 'me';
	if (!owner && !z.uuid().safeParse(key).success) error(400, 'Invalid member.');
	const { user, client } = await caller(request, owner);
	const id = user?.id ?? key;
	const service = createSupabaseServiceClient();
	let query = client
		.from('profile_lists')
		.select('id,title,is_public,items:profile_list_items(media_id)')
		.eq('user_id', id)
		.order('created_at')
		.order('added_at', { referencedTable: 'items' });
	if (!owner) query = query.eq('is_public', true);
	const [lists, overview, member, contributions, claim] = await Promise.all([
		query,
		client.rpc('user_stats_overview', { target_user: id }),
		user ?? service.auth.admin.getUserById(id).then((r) => r.data.user),
		loadApprovedContributions(service, id),
		service
			.from('profile_claims')
			.select('person_name')
			.eq('user_id', id)
			.eq('status', 'approved')
			.maybeSingle()
	]);
	if (lists.error || overview.error || claim.error) error(503, 'Profile unavailable.');
	const stats = overview.data;
	if (!member || !stats || typeof stats !== 'object' || Array.isArray(stats) || !stats.found)
		error(404, 'Member not found.');
	const watched = Number(stats.watched_items) || 0,
		ratings = Number(stats.ratings_count) || 0,
		reviews = Number(stats.reviews_count) || 0;
	return privateResponse({
		id,
		name:
			memberDisplayName({ user_metadata: member.user_metadata }, claim.data?.person_name) ||
			'Jumpflix member',
		credit: claim.data?.person_name ?? '',
		...memberDetails(member.user_metadata),
		watched,
		ratings,
		reviews,
		average: Number(stats.average_rating) || 0,
		points:
			contributions &&
			calculateUserXp({
				watchingCount: watched,
				ratingCount: ratings,
				reviewingCount: reviews,
				contributionsCount: contributions.units
			}).total,
		lists: visibleLists(lists.data, owner)
	});
};

export const POST: RequestHandler = async ({ request }) => {
	const { client, user, token } = await caller(request, true);
	if (!user) error(401, 'Sign in again.');
	if (
		!request.headers.get('content-type')?.startsWith('application/json') ||
		Number(request.headers.get('content-length')) > 8192
	)
		error(400, 'Invalid change.');
	const input = change.safeParse(await request.json().catch(() => null));
	if (!input.success) error(400, 'Invalid change.');
	const c = input.data;
	if (c.action === 'profile') {
		const data = profileFields(c);
		if (!data) error(400, 'Invalid social link.');
		const saved = await fetch(new URL('/auth/v1/user', PUBLIC_SUPABASE_URL), {
			method: 'PUT',
			redirect: 'error',
			headers: {
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				Authorization: 'Bearer ' + token,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({ data })
		});
		if (!saved.ok) error(503, 'Profile could not be saved.');
	} else if (c.action === 'create') {
		const result = await client
			.from('profile_lists')
			.insert({ user_id: user.id, title: c.title, is_public: c.visible });
		if (result.error) error(409, 'Could not create list.');
	} else if (c.action === 'edit' || c.action === 'delete') {
		const table = client.from('profile_lists');
		const operation =
			c.action === 'delete'
				? table.delete()
				: table.update({ title: c.title, is_public: c.visible });
		const result = await operation
			.eq('id', c.list)
			.eq('user_id', user.id)
			.select('id')
			.maybeSingle();
		if (result.error || !result.data) error(409, 'Could not change list.');
	} else {
		const table = client.from('profile_list_items');
		const result =
			c.action === 'add'
				? await table.upsert({ list_id: c.list, media_id: c.media }, { ignoreDuplicates: true })
				: await table
						.delete()
						.eq('list_id', c.list)
						.eq('media_id', c.media)
						.select('list_id')
						.maybeSingle();
		if (result.error || (c.action === 'remove' && !result.data))
			error(409, 'Could not change list.');
	}
	return privateResponse({ ok: true });
};
