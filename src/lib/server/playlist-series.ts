import { z } from 'zod';
import { isYouTubeVideoId } from '../youtube-thumbnails';
import { fetchPlaylistItems, type PlaylistItem } from './youtube-playlist.server';

function parsePlaylistId(input: string): string | null {
	const trimmed = input.trim();
	if (!trimmed) return null;

	try {
		const url = new URL(trimmed);
		const host = url.hostname.toLowerCase();
		if (host === 'youtube.com' || host === 'www.youtube.com') {
			const listParam = url.searchParams.get('list');
			if (listParam && /^[A-Za-z0-9_-]{10,}$/.test(listParam)) return listParam;
		}
	} catch {
		// Keep parsing as a raw playlist ID.
	}

	if (/^[A-Za-z0-9_-]{10,}$/.test(trimmed)) return trimmed;
	return null;
}

type EpisodeOrder = 'playlist' | 'reverse' | 'oldest' | 'newest';

// An admin may save the exact preview even when YouTube goes down between
// loading and submitting the form. Never accept arbitrary thumbnail URLs.
const previewItems = z
	.array(
		z.object({
			id: z.string().trim().refine(isYouTubeVideoId),
			title: z.string().trim().min(1).max(1024),
			publishedAt: z.iso.datetime({ offset: true }).optional()
		})
	)
	.transform((items) =>
		items.map((item, index) => ({
			...item,
			position: index + 1,
			thumbnail: `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`
		}))
	);

type SeasonDraft = {
	playlistId: string;
	customName: string | null;
	episodeOrder: EpisodeOrder;
	excludedVideoIds: string[];
	preview?: PlaylistItem[];
};

function parseEpisodeOrder(value: unknown): EpisodeOrder {
	return value === 'reverse' || value === 'oldest' || value === 'newest' ? value : 'playlist';
}

function orderPlaylistItems(items: PlaylistItem[], episodeOrder: EpisodeOrder): PlaylistItem[] {
	if (episodeOrder === 'playlist') return items;
	if (episodeOrder === 'reverse') return items.toReversed();

	const direction = episodeOrder === 'oldest' ? 1 : -1;
	return items
		.map((item, index) => ({ item, index, publishedAt: Date.parse(item.publishedAt ?? '') }))
		.sort((a, b) => {
			const aHasDate = Number.isFinite(a.publishedAt);
			const bHasDate = Number.isFinite(b.publishedAt);
			if (!aHasDate && !bHasDate) return a.index - b.index;
			if (!aHasDate) return 1;
			if (!bHasDate) return -1;
			return (a.publishedAt - b.publishedAt) * direction || a.index - b.index;
		})
		.map(({ item }) => item);
}

export function parseSeasonDrafts(form: FormData): SeasonDraft[] {
	const raw = String(form.get('seasons_json') || '').trim();
	if (raw) {
		try {
			const parsed = JSON.parse(raw) as Array<{
				playlistId?: unknown;
				customName?: unknown;
				episodeOrder?: unknown;
				excludedVideoIds?: unknown;
				preview?: unknown;
			}>;
			if (Array.isArray(parsed)) {
				const drafts = parsed
					.map((item): SeasonDraft | null => {
						const playlistId = parsePlaylistId(String(item?.playlistId || ''));
						if (!playlistId) return null;
						const customName = String(item?.customName || '').trim() || null;
						const excludedVideoIds = Array.isArray(item?.excludedVideoIds)
							? item.excludedVideoIds
									.map((id) => String(id).trim())
									.filter((id) => /^[A-Za-z0-9_-]{6,}$/.test(id))
							: [];
						return {
							playlistId,
							customName,
							episodeOrder: parseEpisodeOrder(item?.episodeOrder),
							excludedVideoIds: [...new Set(excludedVideoIds)],
							preview: item?.preview === undefined ? undefined : previewItems.parse(item.preview)
						};
					})
					.filter((item): item is SeasonDraft => item !== null);
				return drafts.length === parsed.length ? drafts : [];
			}
		} catch {
			return [];
		}
	}

	const legacyPlaylistId = parsePlaylistId(String(form.get('playlist_id') || ''));
	if (!legacyPlaylistId) return [];

	return [
		{
			playlistId: legacyPlaylistId,
			customName: String(form.get('season_name') || '').trim() || null,
			episodeOrder: 'playlist',
			excludedVideoIds: []
		}
	];
}

export async function preparePlaylistSeasons(
	seasons: SeasonDraft[],
	loadItems = fetchPlaylistItems
) {
	return Promise.all(
		seasons.map(async (season, index) => {
			const number = index + 1;
			const items =
				season.preview ??
				(await loadItems(season.playlistId).catch(() => {
					throw new Error(`Could not load the playlist for season ${number}. Try again.`);
				}));
			const excluded = new Set(season.excludedVideoIds);
			const included = items.filter((item) => !excluded.has(item.id));
			if (!included.length)
				throw new Error(`No episodes selected or available for season ${number}.`);
			return {
				season_number: number,
				playlist_id: season.playlistId,
				custom_name: season.customName,
				episodes: orderPlaylistItems(included, season.episodeOrder).map((item, i) => ({
					episode_number: i + 1,
					video_id: item.id,
					title: item.title,
					thumbnail: item.thumbnail ?? null,
					published_at: item.publishedAt ?? null
				}))
			};
		})
	);
}
