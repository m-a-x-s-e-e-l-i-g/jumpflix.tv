import { movieVideoSource, type VideoMetadata } from '../tv/video-discovery';
import type { Movie } from '../tv/types';
import { verifiedDate } from '../seo';
import { decode } from 'html-entities';

export function extractYouTubePlayerResponse(html: string): Record<string, any> | null {
	const index = html.search(
		/(?:ytInitialPlayerResponse\s*=|window\["ytInitialPlayerResponse"\]\s*=)/
	);
	if (index < 0) return null;
	const start = html.indexOf('{', index);
	if (start < 0) return null;
	let depth = 0,
		inString = false,
		escaped = false;
	for (let i = start; i < html.length; i++) {
		const ch = html[i];
		if (inString) {
			if (escaped) escaped = false;
			else if (ch === '\\') escaped = true;
			else if (ch === '"') inString = false;
			continue;
		}
		if (ch === '"') inString = true;
		else if (ch === '{') depth++;
		else if (ch === '}' && --depth === 0) {
			try {
				return JSON.parse(html.slice(start, i + 1));
			} catch {
				return null;
			}
		}
	}
	return null;
}

export function youtubeUploadDate(html: string, videoId: string): string | undefined {
	const player = extractYouTubePlayerResponse(html);
	if (player?.videoDetails?.videoId !== videoId) return undefined;
	const date = player?.microformat?.playerMicroformatRenderer?.uploadDate;
	return typeof date === 'string' ? verifiedDate(date) : undefined;
}

export async function fetchYouTubeOEmbed(
	videoId: string,
	signal: AbortSignal,
	request = fetch
): Promise<{ title?: unknown; author_name?: unknown } | null> {
	const endpoint = new URL('https://www.youtube.com/oembed');
	endpoint.searchParams.set('url', `https://www.youtube.com/watch?v=${videoId}`);
	endpoint.searchParams.set('format', 'json');
	const response = await request(endpoint, { signal, redirect: 'error' });
	return response.ok ? response.json().catch(() => null) : null;
}

async function fetchYouTubeDataApiMetadata(videoId: string, apiKey: string, request: typeof fetch) {
	const endpoint = new URL('https://www.googleapis.com/youtube/v3/videos');
	endpoint.searchParams.set('id', videoId);
	endpoint.searchParams.set('part', 'snippet,contentDetails');
	endpoint.searchParams.set(
		'fields',
		'items(id,snippet(title,description,channelTitle,publishedAt),contentDetails(duration))'
	);
	const response = await request(endpoint, {
		headers: { 'x-goog-api-key': apiKey },
		redirect: 'error',
		signal: AbortSignal.timeout(3500)
	});
	if (!response.ok) {
		console.warn('[YouTube Data API] Video lookup returned HTTP', response.status);
		return null;
	}
	const { items } = await response.json();
	const video = Array.isArray(items) ? items.find((item) => item?.id === videoId) : null;
	const snippet = video?.snippet;
	if (typeof snippet?.title !== 'string' || !snippet.title.trim()) return null;

	const duration = video?.contentDetails?.duration;
	const parts =
		typeof duration === 'string'
			? /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration)
			: null;
	const [, days = '0', hours = '0', minutes = '0', seconds = '0'] = parts ?? [];
	return {
		title: snippet.title,
		description: typeof snippet.description === 'string' ? snippet.description : '',
		author: typeof snippet.channelTitle === 'string' ? snippet.channelTitle : '',
		lengthSeconds:
			Number(days) * 86400 + Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds),
		publishedAt:
			typeof snippet.publishedAt === 'string' ? (verifiedDate(snippet.publishedAt) ?? '') : '',
		partial: false
	};
}

export async function fetchYouTubeImportMetadata(
	videoId: string,
	request = fetch,
	apiKey?: string
) {
	if (apiKey) {
		const metadata = await fetchYouTubeDataApiMetadata(videoId, apiKey, request).catch(() => null);
		if (metadata) return metadata;
	}

	try {
		const response = await request(`https://www.youtube.com/watch?v=${videoId}`, {
			headers: { 'user-agent': 'Mozilla/5.0 (compatible; JumpFlixAdminBot/1.0)' },
			signal: AbortSignal.timeout(4500)
		});
		if (response.ok) {
			const html = await response.text();
			const details = extractYouTubePlayerResponse(html)?.videoDetails;
			if (details?.videoId === videoId && typeof details.title === 'string' && details.title) {
				return {
					title: details.title,
					description: String(details.shortDescription || ''),
					author: String(details.author || ''),
					lengthSeconds: Number(details.lengthSeconds) || 0,
					publishedAt: youtubeUploadDate(html, videoId) ?? '',
					partial: false
				};
			}
		}
	} catch {
		// Netlify can receive a watch page without player details even when a video is public.
	}

	const embed = await fetchYouTubeOEmbed(videoId, AbortSignal.timeout(3000), request).catch(
		() => null
	);
	const title = typeof embed?.title === 'string' ? decode(embed.title).trim() : '';
	if (!title) return null;
	return {
		title,
		description: '',
		author: typeof embed?.author_name === 'string' ? decode(embed.author_name).trim() : '',
		lengthSeconds: 0,
		publishedAt: '',
		partial: true
	};
}

export function vimeoUploadDate(
	body: Record<string, unknown>,
	videoId: string
): string | undefined {
	if (String(body.video_id ?? '') !== videoId) return undefined;
	// Vimeo oEmbed may use a space-separated timestamp without a timezone.
	// Keep only the provider's calendar date in that case, rather than inventing a timezone.
	const date = typeof body.upload_date === 'string' ? body.upload_date : '';
	return verifiedDate(date.includes(' ') ? date.split(' ')[0] : date);
}

/** Provider requests happen during import/backfill, never in public page loads. */
export async function fetchMovieVideoMetadata(
	movie: Movie,
	request = fetch
): Promise<VideoMetadata | null> {
	const source = movieVideoSource(movie);
	if (!source?.embedUrl || !['youtube', 'vimeo'].includes(source.kind)) return null;
	const id = source.sourceKey.split('/')[1];
	const providerUrl =
		source.kind === 'youtube'
			? `https://www.youtube.com/watch?v=${id}`
			: `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://${source.sourceKey.replace('vimeo/', 'vimeo.com/')}`)}`;
	const response = await request(providerUrl, {
		headers: { 'user-agent': 'Mozilla/5.0 (compatible; JumpFlixAdminBot/1.0)' },
		signal: AbortSignal.timeout(15000)
	});
	if (!response.ok) throw new Error(`Provider metadata returned HTTP ${response.status}`);
	const publishedAt =
		source.kind === 'youtube'
			? youtubeUploadDate(await response.text(), id)
			: vimeoUploadDate(await response.json(), id);
	return publishedAt ? { sourceKey: source.sourceKey, publishedAt } : null;
}
