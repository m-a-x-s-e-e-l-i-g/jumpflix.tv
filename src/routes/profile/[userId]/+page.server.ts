import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { createSupabaseServiceClient } from '$lib/server/supabaseClient';
import { suggestPeopleNames } from '$lib/server/people-suggest';
import { slugify } from '$lib/tv/slug';
import type { Actions, PageServerLoad } from './$types';

const uuid = z.uuid();
const titleField = z.string().trim().min(1).max(80);
const mediaField = z
	.string()
	.regex(/^[1-9]\d*$/)
	.transform(Number)
	.pipe(z.int().positive());
const slotField = z.enum(['1', '2', '3', '4']).transform(Number);
const cardColumns = 'id, title, slug, type, thumbnail, year';

export const load: PageServerLoad = async ({ params, locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, follow' });
	const userId = params.userId.toLowerCase();
	if (!uuid.safeParse(userId).success) error(404, 'Member not found');
	if (params.userId !== userId) redirect(308, `/profile/${userId}`);
	const { user } = await locals.safeGetSession();
	const isOwner = user?.id === userId;
	const supabase = locals.supabase;
	const query = isOwner ? (url.searchParams.get('q') ?? '').trim().slice(0, 100) : '';

	let claimQuery = createSupabaseServiceClient()
		.from('profile_claims')
		.select('person_slug, person_name, status')
		.eq('user_id', userId)
		.order('created_at');
	if (!isOwner) claimQuery = claimQuery.eq('status', 'approved');
	let listQuery = supabase
		.from('profile_lists')
		.select(
			`id, title, is_public, items:profile_list_items(media_id, media:media_items(${cardColumns}))`
		)
		.eq('user_id', userId)
		.order('created_at')
		.order('added_at', { referencedTable: 'items' })
		.order('media_id', { referencedTable: 'items' });
	if (!isOwner) listQuery = listQuery.eq('is_public', true);

	const [overview, favorites, lists, claims, search] = await Promise.all([
		supabase.rpc('user_stats_overview', { target_user: userId }),
		supabase
			.from('profile_favorites')
			.select(`slot, media:media_items(${cardColumns})`)
			.eq('user_id', userId)
			.order('slot'),
		listQuery,
		claimQuery,
		query
			? supabase
					.from('media_items')
					.select(cardColumns)
					.ilike('title', `%${query.replace(/[\\%_*]/g, '\\$&')}%`)
					.order('title')
					.order('id')
					.limit(20)
			: null
	]);

	for (const result of [overview, favorites, lists, claims, search]) {
		if (result?.error) {
			console.error('[profile] Load failed:', result.error.message);
			error(503, 'This profile is temporarily unavailable.');
		}
	}

	const stats = overview.data;
	if (!stats || typeof stats !== 'object' || Array.isArray(stats) || !stats.found) {
		error(404, 'Member not found');
	}

	const verifiedClaim = claims.data?.find(({ status }) => status === 'approved');
	const canClaimCredits = isOwner && !verifiedClaim;
	const personQuery = canClaimCredits
		? (url.searchParams.get('person') ?? '').trim().slice(0, 100)
		: '';
	const people = personQuery ? await suggestPeopleNames({ query: personQuery }) : [];

	return {
		userId,
		isOwner,
		displayName:
			typeof stats.username === 'string'
				? stats.username.trim() || 'Jumpflix member'
				: 'Jumpflix member',
		stats: {
			watched: Number(stats.watched_items) || 0,
			ratings: Number(stats.ratings_count) || 0,
			reviews: Number(stats.reviews_count) || 0,
			average: Number(stats.average_rating) || 0
		},
		favorites: favorites.data ?? [],
		lists: lists.data ?? [],
		claims: verifiedClaim ? [verifiedClaim] : (claims.data ?? []),
		canClaimCredits,
		query,
		films: search?.data ?? [],
		personQuery,
		people: Array.from(new Map(people.map(({ name }) => [slugify(name), name])).entries()).filter(
			([slug]) => slug
		)
	};
};

async function requireOwner(locals: App.Locals, userId: string) {
	const { user } = await locals.safeGetSession();
	if (!user || user.id !== userId.toLowerCase())
		error(403, 'Only the profile owner can edit this page.');
	return user.id;
}

function saveFailed(problem: { message: string }) {
	console.error('[profile] Save failed:', problem.message);
	return fail(500, { message: 'We couldn’t save that change. Please try again.' });
}

export const actions: Actions = {
	list: async ({ locals, params, request }) => {
		const userId = await requireOwner(locals, params.userId);
		const form = await request.formData();
		const command = form.get('command');
		const listId = uuid.safeParse(form.get('list_id'));
		const lists = locals.supabase.from('profile_lists');

		if (command === 'delete' && listId.success) {
			const result = await lists
				.delete()
				.eq('id', listId.data)
				.eq('user_id', userId)
				.select('id')
				.maybeSingle();
			if (result.error) return saveFailed(result.error);
			if (!result.data) return fail(404, { message: 'List not found.' });
			return { message: 'List deleted.' };
		}

		const title = titleField.safeParse(form.get('title'));
		if (!title.success) return fail(400, { message: 'Enter a list name of 1–80 characters.' });
		const values = { title: title.data, is_public: form.get('visibility') === 'public' };
		if (command === 'create') {
			const result = await lists.insert({ ...values, user_id: userId });
			if (result.error) return saveFailed(result.error);
			return { message: 'List created.' };
		}
		if (command !== 'edit' || !listId.success)
			return fail(400, { message: 'Choose a list to edit.' });
		const result = await lists
			.update(values)
			.eq('id', listId.data)
			.eq('user_id', userId)
			.select('id')
			.maybeSingle();
		if (result.error) return saveFailed(result.error);
		if (!result.data) return fail(404, { message: 'List not found.' });
		return { message: 'List updated.' };
	},
	pick: async ({ locals, params, request }) => {
		const userId = await requireOwner(locals, params.userId);
		const form = await request.formData();
		const slot = slotField.safeParse(form.get('destination'));
		const listId = uuid.safeParse(form.get('destination'));
		const mediaId = mediaField.safeParse(form.get('media_id'));
		if (!mediaId.success || (!slot.success && !listId.success)) {
			return fail(400, { message: 'Choose a title and where to save it.' });
		}
		const { data: media, error: mediaError } = await locals.supabase
			.from('media_items')
			.select('type')
			.eq('id', mediaId.data)
			.maybeSingle();
		if (mediaError) return saveFailed(mediaError);
		if (!media) return fail(404, { message: 'That title is no longer in the catalog.' });

		if (slot.success) {
			if (media.type !== 'movie')
				return fail(400, { message: 'Choose a film for your favourites.' });
			const result = await locals.supabase
				.from('profile_favorites')
				.upsert(
					{ user_id: userId, slot: slot.data, media_id: mediaId.data },
					{ onConflict: 'user_id,slot' }
				);
			if (result.error?.code === '23505') {
				return fail(409, {
					message: 'That film is already in your favourites. Remove it from its current slot first.'
				});
			}
			if (result.error) return saveFailed(result.error);
			return { message: 'Favourite saved.' };
		}

		if (!listId.success) return fail(400, { message: 'Choose a list.' });
		const result = await locals.supabase
			.from('profile_list_items')
			.upsert({ list_id: listId.data, media_id: mediaId.data }, { ignoreDuplicates: true });
		if (result.error?.code === '42501' || result.error?.code === '23503') {
			return fail(404, { message: 'List not found.' });
		}
		if (result.error) return saveFailed(result.error);
		return { message: 'Title saved to your list.' };
	},
	remove: async ({ locals, params, request }) => {
		const userId = await requireOwner(locals, params.userId);
		const form = await request.formData();
		const slot = slotField.safeParse(form.get('slot'));
		const listId = uuid.safeParse(form.get('list_id'));
		const mediaId = mediaField.safeParse(form.get('media_id'));
		if (!mediaId.success || (!slot.success && !listId.success)) {
			return fail(400, { message: 'Choose a title to remove.' });
		}
		if (slot.success) {
			const result = await locals.supabase
				.from('profile_favorites')
				.delete()
				.eq('user_id', userId)
				.eq('slot', slot.data)
				.eq('media_id', mediaId.data);
			if (result.error) return saveFailed(result.error);
		} else if (listId.success) {
			const result = await locals.supabase
				.from('profile_list_items')
				.delete()
				.eq('list_id', listId.data)
				.eq('media_id', mediaId.data)
				.select('media_id')
				.maybeSingle();
			if (result.error) return saveFailed(result.error);
			if (!result.data) return fail(404, { message: 'List title not found.' });
		}
		return { message: 'Title removed.' };
	}
};
