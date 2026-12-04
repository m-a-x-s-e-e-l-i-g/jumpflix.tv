import { YOUTUBE_DATA_API_KEY } from '$app/env/private';
import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAdmin } from '$lib/server/admin';
import { fetchYouTubeImportMetadata } from '$lib/server/video-metadata';
import { isYouTubeVideoId } from '$lib/youtube-thumbnails';

function inferYearFromIsoDate(isoDate: string): string {
	const clean = isoDate.trim();
	const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
	return m?.[1] ?? '';
}

function formatDurationRoundedToMinutes(seconds: number): string {
	if (seconds <= 0) return '';
	const minutesTotal = Math.max(1, Math.round(seconds / 60));
	const h = Math.floor(minutesTotal / 60);
	const m = minutesTotal % 60;
	if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
	return `${m}m`;
}

export const GET: RequestHandler = async ({ url, locals }) => {
	const { user } = await locals.safeGetSession();
	requireAdmin(user);

	const videoId = url.searchParams.get('videoId')?.trim();
	if (!videoId || !isYouTubeVideoId(videoId)) throw error(400, 'Invalid YouTube video ID.');

	const metadata = await fetchYouTubeImportMetadata(videoId, fetch, YOUTUBE_DATA_API_KEY?.trim());
	if (!metadata)
		throw error(502, 'YouTube did not return video details. Try again or fill them in below.');
	const { lengthSeconds, ...fields } = metadata;
	return json({
		...fields,
		year: inferYearFromIsoDate(fields.publishedAt),
		duration: formatDurationRoundedToMinutes(lengthSeconds),
		videoId
	});
};
