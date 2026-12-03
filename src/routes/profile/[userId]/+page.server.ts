import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { createSupabaseServiceClient } from '$lib/server/supabaseClient';
import { suggestPeopleNames } from '$lib/server/people-suggest';
import { fetchAllContent } from '$lib/server/content-service';
import {
	getPersonInstagramHandles,
	memberProfileKey,
	personCredits,
	removePersonClaim
} from '$lib/server/person-profiles';
import { toCatalogSummary } from '$lib/tv/catalog-summary';
import { memberDetails, memberDisplayName } from '$lib/server/member-details';
import { loadApprovedContributions } from '$lib/server/user-xp';
import { calculateUserXp } from '$lib/xp';
import { getEpisodeUrl, getUrlForItem, slugify } from '$lib/tv/slug';
import { localizeHref } from '$lib/paraglide/runtime';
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
const episodeColumns =
	'id, title, thumbnail, episode_number, season:series_seasons!inner(season_number, series:media_items!inner(slug, type, title, thumbnail))';

type EpisodeRow = {
	id: number;
	title: string | null;
	thumbnail: string | null;
	episode_number: number;
	season: {
		season_number: number;
		series: {
			slug: string;
			type: 'movie' | 'series';
			title: string;
			thumbnail: string | null;
		} | null;
	} | null;
};

function episodeCard(episode: EpisodeRow) {
	const season = episode.season;
	const series = season?.series;
	if (
		!season ||
		!series ||
		series.type !== 'series' ||
		season.season_number < 1 ||
		episode.episode_number < 1
	)
		return null;
	return {
		id: episode.id,
		type: 'episode' as const,
		title: episode.title?.trim() || `Episode ${episode.episode_number}`,
		thumbnail: episode.thumbnail || series.thumbnail,
		detail: `${series.title} · S${season.season_number} E${episode.episode_number}`,
		href: getEpisodeUrl(
			{ slug: series.slug, type: 'series' },
			{
				seasonNumber: season.season_number,
				episodeNumber: episode.episode_number
			}
		)
	};
}

async function resolveMemberProfile(
	service: ReturnType<typeof createSupabaseServiceClient>,
	key: string
) {
	const isUuid = uuid.safeParse(key).success;
	if (!isUuid && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(key)) return null;
	const { data: verifiedClaim, error: lookupError } = await service
		.from('profile_claims')
		.select('user_id, person_slug, person_name')
		.eq(isUuid ? 'user_id' : 'person_slug', key)
		.eq('status', 'approved')
		.maybeSingle();
	if (lookupError) {
		console.error('[profile] Could not resolve credit slug:', lookupError.message);
		error(503, 'This profile is temporarily unavailable.');
	}
	const userId = isUuid ? key : verifiedClaim?.user_id;
	return userId ? { userId, verifiedClaim } : null;
}

export const load: PageServerLoad = async ({ params, locals, request, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, follow' });
	const service = createSupabaseServiceClient();
	const profile = await resolveMemberProfile(service, params.userId.toLowerCase());
	if (!profile) error(404, 'Member not found');
	const { userId, verifiedClaim } = profile;
	const profileKey = memberProfileKey(userId, verifiedClaim?.person_slug);
	if (request.method !== 'POST' && params.userId !== profileKey) {
		redirect(307, localizeHref(`/profile/${profileKey}`) + url.search);
	}
	const { user } = await locals.safeGetSession();
	const isOwner = user?.id === userId;
	const supabase = locals.supabase;
	const query = isOwner ? (url.searchParams.get('q') ?? '').trim().slice(0, 100) : '';
	const pattern = `%${query.replace(/[\\%_*]/g, '\\$&')}%`;

	const episodeSearch = (column: 'title' | 'season.series.title') =>
		supabase
			.from('series_episodes')
			.select(episodeColumns)
			.eq('season.series.type', 'series')
			.gt('season.season_number', 0)
			.gt('episode_number', 0)
			.ilike(column, pattern)
			.order('episode_number')
			.order('id')
			.limit(20);

	const claimQuery =
		isOwner && !verifiedClaim
			? service
					.from('profile_claims')
					.select('person_slug, person_name, status')
					.eq('user_id', userId)
					.neq('status', 'approved')
					.order('created_at')
			: null;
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

	const [
		overview,
		favorites,
		lists,
		claims,
		search,
		episodeTitles,
		seriesTitles,
		publicMember,
		contributions
	] = await Promise.all([
		supabase.rpc('user_stats_overview', { target_user: userId }),
		supabase
			.from('profile_favorites')
			.select(`slot, media:media_items(${cardColumns}), episode:series_episodes(${episodeColumns})`)
			.eq('user_id', userId)
			.order('slot'),
		listQuery,
		claimQuery,
		query
			? supabase
					.from('media_items')
					.select(cardColumns)
					.ilike('title', pattern)
					.order('title')
					.order('id')
					.limit(20)
			: null,
		query ? episodeSearch('title') : null,
		query ? episodeSearch('season.series.title') : null,
		isOwner ? null : service.auth.admin.getUserById(userId),
		loadApprovedContributions(service, userId)
	]);

	for (const result of [overview, favorites, lists, claims, search, episodeTitles, seriesTitles]) {
		if (result?.error) {
			console.error('[profile] Load failed:', result.error.message);
			error(503, 'This profile is temporarily unavailable.');
		}
	}

	const stats = overview.data;
	if (!stats || typeof stats !== 'object' || Array.isArray(stats) || !stats.found) {
		error(404, 'Member not found');
	}
	if (publicMember?.error) error(503, 'This profile is temporarily unavailable.');
	const member = isOwner ? user : publicMember?.data.user;
	const watched = Number(stats.watched_items) || 0;
	const ratings = Number(stats.ratings_count) || 0;
	const reviews = Number(stats.reviews_count) || 0;

	const credits = verifiedClaim
		? await Promise.all([
				fetchAllContent().catch(() => null),
				getPersonInstagramHandles(supabase, verifiedClaim.person_slug)
			]).then(([catalog, instagramHandles]) => {
				const credits = catalog && personCredits(verifiedClaim.person_slug, catalog);
				return {
					slug: verifiedClaim.person_slug,
					name: verifiedClaim.person_name,
					instagramHandles,
					items: credits && credits.filtered.map(toCatalogSummary),
					roles: credits?.roles ?? null
				};
			})
		: null;
	const canClaimCredits = isOwner && !verifiedClaim;
	const personQuery = canClaimCredits
		? (url.searchParams.get('person') ?? '').trim().slice(0, 100)
		: '';
	const people = personQuery ? await suggestPeopleNames({ query: personQuery }) : [];

	return {
		userId,
		profileKey,
		isOwner,
		details: memberDetails(member?.user_metadata),
		displayName: memberDisplayName(member, stats.username) || 'Jumpflix member',
		stats: {
			watched,
			ratings,
			reviews,
			xPop:
				contributions &&
				calculateUserXp({
					watchingCount: watched,
					ratingCount: ratings,
					reviewingCount: reviews,
					contributionsCount: contributions.units
				}).total,
			average: Number(stats.average_rating) || 0
		},
		favorites: (favorites.data ?? []).flatMap(({ slot, media, episode }) => {
			const card = media
				? { ...media, detail: '', href: getUrlForItem(media) }
				: episode && episodeCard(episode);
			return card ? [{ slot, card }] : [];
		}),
		lists: lists.data ?? [],
		claims: claims?.data ?? [],
		credits,
		canClaimCredits,
		query,
		titles: [
			...(search?.data ?? []).map((media) => ({
				...media,
				detail: [media.type === 'movie' ? 'Film' : 'Series', media.year]
					.filter(Boolean)
					.join(' · '),
				href: getUrlForItem(media)
			})),
			...Array.from(
				new Map(
					[...(episodeTitles?.data ?? []), ...(seriesTitles?.data ?? [])].map((episode) => [
						episode.id,
						episode
					])
				).values(),
				episodeCard
			).filter((card) => card !== null)
		],
		personQuery,
		people: Array.from(new Map(people.map(({ name }) => [slugify(name), name])).entries()).filter(
			([slug]) => slug
		)
	};
};

async function requireOwner(locals: App.Locals, profileKey: string) {
	const { user } = await locals.safeGetSession();
	const key = profileKey.toLowerCase();
	const userId = uuid.safeParse(key).success
		? key
		: user && (await resolveMemberProfile(createSupabaseServiceClient(), key))?.userId;
	if (!user || user.id !== userId) error(403, 'Only the profile owner can edit this page.');
	return user.id;
}

function saveFailed(problem: { message: string }) {
	console.error('[profile] Save failed:', problem.message);
	return fail(500, { message: 'We couldn’t save that change. Please try again.' });
}

export const actions: Actions = {
	details: async ({ locals, params, request }) => {
		await requireOwner(locals, params.userId);
		const form = await request.formData();
		const bio = String(form.get('bio') ?? '').trim();
		const instagram = String(form.get('instagram') ?? '')
			.trim()
			.replace(/^@/, '');
		const youtube = String(form.get('youtube') ?? '').trim();
		const details = memberDetails({
			public_bio: bio,
			public_instagram: instagram,
			public_youtube: youtube
		});
		const draft = { bio, instagram, youtube };
		if (bio.length > 400)
			return fail(400, { draft, message: 'Keep your biography to 400 characters.' });
		if (instagram && !details.instagram)
			return fail(400, { draft, message: 'Enter an Instagram handle, for example @jumpflix.' });
		if (youtube && !details.youtube)
			return fail(400, { draft, message: 'Enter a YouTube channel URL or @handle.' });
		const { error: problem } = await locals.supabase.auth.updateUser({
			data: {
				public_bio: details.bio,
				...(instagram === form.get('previous_instagram')
					? {}
					: { public_instagram: details.instagram }),
				public_youtube: details.youtube
			}
		});
		if (problem)
			return fail(500, { draft, message: 'Your profile could not be saved. Please try again.' });
		return { message: 'Profile updated.' };
	},
	unlink: async ({ locals, params, request, url }) => {
		const userId = await requireOwner(locals, params.userId);
		const slug = (await request.formData()).get('person_slug');
		if (typeof slug !== 'string' || !slug || slugify(slug) !== slug) {
			return fail(400, { message: 'Choose your linked credits to unlink.' });
		}
		const result = await removePersonClaim(createSupabaseServiceClient(), userId, slug, 'approved');
		if (result.error) return saveFailed(result.error);
		if (!result.data)
			return fail(409, {
				message: 'Your linked credits have changed. Refresh the page to see the current link.'
			});
		if (!uuid.safeParse(params.userId).success) {
			const query = url.searchParams.get('q');
			redirect(
				303,
				localizeHref(`/profile/${userId}`) +
					(query ? `?q=${encodeURIComponent(query)}` : '') +
					'#credits'
			);
		}
		return { message: 'Credits unlinked.' };
	},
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
		const isEpisode = form.has('episode_id');
		const titleId = mediaField.safeParse(form.get(isEpisode ? 'episode_id' : 'media_id'));
		if (
			!titleId.success ||
			(!slot.success && !listId.success) ||
			(isEpisode && (!slot.success || form.has('media_id')))
		) {
			return fail(400, { message: 'Choose a title and where to save it.' });
		}
		if (isEpisode) {
			const { data: episode, error: episodeError } = await locals.supabase
				.from('series_episodes')
				.select(episodeColumns)
				.eq('id', titleId.data)
				.maybeSingle();
			if (episodeError) return saveFailed(episodeError);
			if (!episode || !episodeCard(episode))
				return fail(404, { message: 'That episode is no longer in the catalog.' });
		} else {
			const { data: media, error: mediaError } = await locals.supabase
				.from('media_items')
				.select('type')
				.eq('id', titleId.data)
				.maybeSingle();
			if (mediaError) return saveFailed(mediaError);
			if (!media) return fail(404, { message: 'That title is no longer in the catalog.' });
			if (slot.success && media.type !== 'movie')
				return fail(400, {
					message: 'Choose a film or an individual episode for your favourites.'
				});
		}

		if (slot.success) {
			const result = await locals.supabase.from('profile_favorites').upsert(
				{
					user_id: userId,
					slot: slot.data,
					media_id: isEpisode ? null : titleId.data,
					episode_id: isEpisode ? titleId.data : null
				},
				{ onConflict: 'user_id,slot' }
			);
			if (result.error?.code === '23505') {
				return fail(409, {
					message: `That ${isEpisode ? 'episode' : 'film'} is already in your favourites. Remove it from its current slot first.`
				});
			}
			if (result.error?.code === '23503')
				return fail(404, { message: 'That title is no longer in the catalog.' });
			if (result.error) return saveFailed(result.error);
			return { message: 'Favourite saved.' };
		}

		if (!listId.success) return fail(400, { message: 'Choose a list.' });
		const result = await locals.supabase
			.from('profile_list_items')
			.upsert({ list_id: listId.data, media_id: titleId.data }, { ignoreDuplicates: true });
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
		const isEpisode = form.has('episode_id');
		const titleColumn = isEpisode ? 'episode_id' : 'media_id';
		const titleId = mediaField.safeParse(form.get(titleColumn));
		if (
			!titleId.success ||
			(!slot.success && !listId.success) ||
			(isEpisode && (!slot.success || form.has('media_id')))
		) {
			return fail(400, { message: 'Choose a title to remove.' });
		}
		if (slot.success) {
			const result = await locals.supabase
				.from('profile_favorites')
				.delete()
				.eq('user_id', userId)
				.eq('slot', slot.data)
				.eq(titleColumn, titleId.data);
			if (result.error) return saveFailed(result.error);
		} else if (listId.success) {
			const result = await locals.supabase
				.from('profile_list_items')
				.delete()
				.eq('list_id', listId.data)
				.eq('media_id', titleId.data)
				.select('media_id')
				.maybeSingle();
			if (result.error) return saveFailed(result.error);
			if (!result.data) return fail(404, { message: 'List title not found.' });
		}
		return { message: 'Title removed.' };
	}
};
