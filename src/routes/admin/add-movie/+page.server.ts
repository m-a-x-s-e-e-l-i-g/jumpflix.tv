import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import type { Actions, PageServerLoad } from './$types';
import { createSupabaseServiceClient } from '$lib/server/supabaseClient';
import { requireAdmin } from '$lib/server/admin';
import { slugify } from '$lib/tv/slug';
import { importSpotifyTracklistFromYouTube } from '$lib/server/tracklist-import.server';
import { invalidateContentCache } from '$lib/server/content-service';
import { parseSeasonDrafts, preparePlaylistSeasons } from '$lib/server/playlist-series';
import { fetchMovieVideoMetadata } from '$lib/server/video-metadata';
import { linkSubmissionTitle, videoSourceUrl } from '$lib/server/video-submission-source';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	const { user } = await locals.safeGetSession();
	requireAdmin(user);
	const submissionId = url.searchParams.get('submission');
	if (submissionId === null) return { submission: null };
	setHeaders({ 'cache-control': 'private, no-store' });
	const id = z.uuid().safeParse(submissionId);
	if (!id.success) error(404, 'Submission not found.');
	const result = await createSupabaseServiceClient()
		.from('video_submissions')
		.select('id, title, source')
		.eq('id', id.data)
		.eq('status', 'approved')
		.maybeSingle();
	if (result.error) error(503, 'Could not load this submission. Try again.');
	if (!result.data) error(404, 'This submission is no longer waiting to be added.');
	const { title, source } = result.data;
	const sourceUrl = source ? videoSourceUrl(source) : null;
	return {
		submission: {
			id: result.data.id,
			title: source && title === linkSubmissionTitle ? null : title,
			sourceUrl,
			sourceNote: sourceUrl ? null : source
		}
	};
};

function parseArrayInput(input: string): string[] {
	if (!input.trim()) return [];
	return input
		.split(',')
		.map((s) => s.trim())
		.filter((s) => s.length > 0);
}

export const actions: Actions = {
	save: async ({ request, locals, url }) => {
		const { user } = await locals.safeGetSession();
		requireAdmin(user);

		const form = await request.formData();
		const submissionId = z.uuid().nullable().safeParse(url.searchParams.get('submission'));
		if (!submissionId.success) return fail(400, { message: 'Invalid submission.' });

		const title = String(form.get('title') || '').trim();
		if (!title) return fail(400, { message: 'Title is required' });

		const year = String(form.get('year') || '').trim() || null;
		const defaultSlug = year ? `${slugify(title)}-${year}` : slugify(title);
		const slugInput = String(form.get('slug') || '').trim();
		const slug = slugInput || defaultSlug;

		const providerInput = String(form.get('provider') || '')
			.trim()
			.toLowerCase();
		let normalizedProvider: string | null = providerInput || null;

		let youtubeVideoId = String(form.get('video_id') || '').trim() || null;
		let vimeoId = String(form.get('vimeo_id') || '').trim() || null;
		const streamUrl = String(form.get('stream_url') || '').trim() || null;

		if (providerInput === 'vimeo') {
			if (!vimeoId && youtubeVideoId) vimeoId = youtubeVideoId;
			youtubeVideoId = null;
		}

		if (providerInput === 'youtube') {
			if (!youtubeVideoId && vimeoId) youtubeVideoId = vimeoId;
			vimeoId = null;
		}

		if (!normalizedProvider) {
			if (vimeoId && !youtubeVideoId) normalizedProvider = 'vimeo';
			if (youtubeVideoId && !vimeoId) normalizedProvider = 'youtube';
			if (streamUrl) {
				if (/\.m3u8(?:$|[?#])/i.test(streamUrl)) normalizedProvider = 'hls';
				else if (/(bunnycdn|b-cdn|mediadelivery|bunny)/i.test(streamUrl))
					normalizedProvider = 'bunny';
				else normalizedProvider = 'direct';
			}
		}

		const supabase = createSupabaseServiceClient();
		// Re-fetch from the selected provider on the server; never trust a browser-supplied date.
		let videoMetadata = null;
		try {
			videoMetadata = await fetchMovieVideoMetadata({
				id: 0,
				slug,
				type: 'movie',
				title,
				paid: form.get('paid') === 'true',
				videoId: youtubeVideoId ?? undefined,
				vimeoId: vimeoId ?? undefined,
				streamUrl: streamUrl ?? undefined
			});
		} catch {
			/* Missing provider metadata must not prevent saving a film. */
		}

		const { data, error } = await supabase
			.rpc('save_catalog_entry', {
				submission_id: submissionId.data,
				entry: {
					slug,
					type: 'movie',
					title,
					description: String(form.get('description') || '').trim() || null,
					year,
					duration: String(form.get('duration') || '').trim() || null,
					video_id: youtubeVideoId,
					vimeo_id: vimeoId,
					video_metadata: videoMetadata,
					thumbnail: String(form.get('thumbnail') || '').trim() || null,
					blurhash: String(form.get('blurhash') || '').trim() || null,
					paid: form.get('paid') === 'true',
					provider: normalizedProvider,
					external_url: String(form.get('external_url') || '').trim() || null,
					stream_url: streamUrl,
					trakt: String(form.get('trakt') || '').trim() || null,
					creators: parseArrayInput(String(form.get('creators') || '')),
					starring: parseArrayInput(String(form.get('starring') || ''))
				}
			})
			.single();

		if (error) {
			return fail(400, { message: error.message });
		}

		// Best-effort: auto-import Spotify-backed tracklist from YouTube metadata.
		// Never block saving the movie on this step.
		try {
			if (youtubeVideoId) {
				await importSpotifyTracklistFromYouTube({
					supabase,
					movieId: data.id,
					youtubeVideoId
				});
			}
		} catch {
			// best-effort only
		}

		// Ensure the new movie is visible immediately after redirect.
		await invalidateContentCache();

		redirect(302, `/movie/${data.slug}`);
	},

	savePlaylistSeries: async ({ request, locals, url }) => {
		const { user } = await locals.safeGetSession();
		requireAdmin(user);

		const form = await request.formData();
		const submissionId = z.uuid().nullable().safeParse(url.searchParams.get('submission'));
		if (!submissionId.success) return fail(400, { message: 'Invalid submission.' });

		const title = String(form.get('title') || '').trim();
		if (!title) return fail(400, { message: 'Title is required' });

		const seasons = parseSeasonDrafts(form);
		if (seasons.length === 0) {
			return fail(400, { message: 'Enter a valid playlist for every season.' });
		}

		const year = String(form.get('year') || '').trim() || null;
		const defaultSlug = year ? `${slugify(title)}-${year}` : slugify(title);
		const slugInput = String(form.get('slug') || '').trim();
		const slug = slugInput || defaultSlug;

		const supabase = createSupabaseServiceClient();

		let prepared;
		try {
			prepared = await preparePlaylistSeasons(seasons);
		} catch (err) {
			return fail(400, { message: err instanceof Error ? err.message : 'Could not load episodes.' });
		}

		const { data: series, error: seriesError } = await supabase
			.rpc('save_playlist_series', {
				submission_id: submissionId.data,
				entry: {
					slug,
					type: 'series',
					title,
					description: String(form.get('description') || '').trim() || null,
					year,
					thumbnail: String(form.get('thumbnail') || '').trim() || null,
					blurhash: String(form.get('blurhash') || '').trim() || null,
					paid: form.get('paid') === 'true',
					provider: 'youtube',
					creators: parseArrayInput(String(form.get('creators') || '')),
					starring: parseArrayInput(String(form.get('starring') || ''))
				},
				seasons: prepared
			})
			.single();

		if (seriesError) {
			return fail(400, { message: seriesError.message });
		}

		await invalidateContentCache();

		redirect(302, `/series/${series.slug}`);
	}
};
