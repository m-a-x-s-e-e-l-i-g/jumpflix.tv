import { decode } from 'html-entities';
import { z } from 'zod';
import { isYouTubeVideoId } from '../youtube-thumbnails';
import { extractYouTubePlayerResponse } from './video-metadata';
import { scrapePlaylistInfo } from './youtube-playlist.server';

export const linkSubmissionTitle = 'Video link submitted';

export const videoTitle = z
	.string()
	.trim()
	.min(1)
	.max(160)
	.refine((title) => !/https?:\/\/|\S+@\S+\.\S+|[\r\n]/i.test(title));

const bareVideoUrl = /^(?:(?:www|m|music|player)\.)?(?:youtube\.com|youtu\.be|vimeo\.com)\//i;

export function looksLikeVideoLink(value: string) {
	return /^(?:https?:|www\.|[a-z][\w+.-]*:\/\/)/i.test(value) || bareVideoUrl.test(value);
}

export function videoSourceUrl(source: string): string | null {
	try {
		const url = new URL(
			/^www\./i.test(source) || bareVideoUrl.test(source) ? `https://${source}` : source
		);
		return (url.protocol === 'https:' || url.protocol === 'http:') &&
			!url.username &&
			!url.password &&
			url.href.length <= 400
			? url.href
			: null;
	} catch {
		return null;
	}
}

type SubmissionSource = { url: string; key: string } & (
	| { kind: 'youtube' | 'playlist' | 'vimeo'; id: string }
	| { kind: 'other' }
);

export function parseVideoSubmissionSource(source: string): SubmissionSource | null {
	const url = videoSourceUrl(source);
	if (!url) return null;
	const parsed = new URL(url);
	const { hostname, pathname, searchParams } = parsed;
	if (
		hostname === 'youtu.be' ||
		/^(?:(?:www|m|music)\.)?youtube\.com$/.test(hostname) ||
		/^(?:www\.)?youtube-nocookie\.com$/.test(hostname)
	) {
		const videoId =
			hostname === 'youtu.be'
				? pathname.split('/')[1]
				: pathname === '/watch'
					? searchParams.get('v')
					: pathname.match(/^\/(?:shorts|embed|live|v)\/([^/]+)\/?$/)?.[1];
		if (videoId && isYouTubeVideoId(videoId))
			return { url, kind: 'youtube', id: videoId, key: `youtube:${videoId}` };
		const list = searchParams.get('list');
		if ((pathname === '/playlist' || pathname === '/watch') && list && /^[\w-]{10,}$/.test(list)) {
			return { url, kind: 'playlist', id: list, key: `playlist:${list}` };
		}
	}
	if (/^(?:www\.|player\.)?vimeo\.com$/.test(hostname)) {
		const id = pathname.match(/^\/(?:video\/)?(\d+)(?:\/[a-z\d]+)?\/?$/i)?.[1];
		if (id) return { url, kind: 'vimeo', id, key: `vimeo:${id}` };
	}

	for (const name of [...searchParams.keys()]) {
		if (/^(?:utm_.+|fbclid|gclid|msclkid|igsh)$/i.test(name)) searchParams.delete(name);
	}
	searchParams.sort();
	return { url, kind: 'other', key: parsed.href };
}

function publicTitle(value: unknown) {
	if (typeof value !== 'string') return null;
	const text = decode(value)
		.replace(/\s+/gu, ' ')
		.trim()
		.slice(0, 160)
		.replace(/[\uD800-\uDBFF]$/, '');
	const result = videoTitle.safeParse(text);
	return result.success && !/^(?:YouTube|Vimeo|Video unavailable)$/i.test(result.data)
		? result.data
		: null;
}

export async function lookupSubmissionTitle(source: SubmissionSource): Promise<string | null> {
	if (source.kind === 'other') return null;
	const signal = AbortSignal.timeout(2600);
	try {
		if (source.kind === 'playlist')
			return publicTitle((await scrapePlaylistInfo(source.id, signal)).title);
		const video =
			source.kind === 'youtube' ? `https://www.youtube.com/watch?v=${source.id}` : source.url;
		const endpoint = new URL(
			source.kind === 'youtube'
				? 'https://www.youtube.com/oembed'
				: 'https://vimeo.com/api/oembed.json'
		);
		endpoint.searchParams.set('url', video);
		endpoint.searchParams.set('format', 'json');
		const response = await fetch(endpoint, { signal, redirect: 'error' });
		const metadata = response.ok ? await response.json().catch(() => null) : null;
		const title = publicTitle(metadata?.title);
		if (title || source.kind === 'vimeo') return title;
		const watch = await fetch(video, { signal, redirect: 'error' });
		if (!watch.ok) return null;
		const details = extractYouTubePlayerResponse(await watch.text())?.videoDetails;
		return details?.videoId === source.id ? publicTitle(details.title) : null;
	} catch {
		return null;
	}
}
