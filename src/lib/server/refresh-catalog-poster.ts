import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../supabase/types';
import { moviePosterSource } from '../movie-poster-source';
import { isYouTubeVideoId } from '../youtube-thumbnails';
import { fetchPlaylistItems } from './youtube-playlist.server';
import { posterRequest, type PosterRequest, type PosterResult } from './poster-jobs';

async function seriesPosterSource(db: SupabaseClient<Database>, seriesId: number) {
	const { data, error } = await db
		.from('series_seasons')
		.select('playlist_id, series_episodes(episode_number, video_id)')
		.eq('series_id', seriesId)
		.order('season_number');
	if (error) throw new Error('Could not load series episodes.');
	for (const season of data ?? []) {
		const episode = season.series_episodes
			.sort((a, b) => a.episode_number - b.episode_number)
			.find((ep) => isYouTubeVideoId(ep.video_id ?? ''));
		if (episode?.video_id) return { videoId: episode.video_id };
	}
	// Legacy imports can have a playlist but no saved episodes.
	const playlistId = data?.find((season) => season.playlist_id)?.playlist_id;
	return playlistId ? { playlistId } : null;
}

export async function refreshCatalogPoster(
	db: SupabaseClient<Database>,
	mediaId: number,
	type: 'movie' | 'series',
	generate: (input: PosterRequest) => Promise<PosterResult>
) {
	const { data: item, error } = await db
		.from('media_items')
		.select('slug, video_id, thumbnail')
		.eq('id', mediaId)
		.eq('type', type)
		.single();
	if (error || !item) throw new Error('Catalog entry not found.');

	const episode = type === 'series' ? await seriesPosterSource(db, mediaId) : null;
	const episodeVideoId = episode?.playlistId
		? (await fetchPlaylistItems(episode.playlistId))[0]?.id
		: episode?.videoId;
	const source =
		type === 'movie'
			? moviePosterSource(item.video_id, item.thumbnail)
			: episodeVideoId && { videoId: episodeVideoId };
	if (!source) throw new Error('Poster source not found.');
	const input = posterRequest.parse({ slug: item.slug, ...source });
	const result = await generate(input);

	// Don't replace a poster or video another admin changed while generation ran.
	if (type === 'series') {
		const latest = await seriesPosterSource(db, mediaId);
		if (latest?.videoId !== episode?.videoId || latest?.playlistId !== episode?.playlistId) {
			throw new Error('The first episode changed during generation.');
		}
	}
	const update = db
		.from('media_items')
		.update({ thumbnail: result.posterUrl, blurhash: null })
		.eq('id', mediaId)
		.eq('type', type)
		.eq('slug', item.slug);
	if (type === 'movie') {
		if (item.video_id === null) update.is('video_id', null);
		else update.eq('video_id', item.video_id);
	}
	const current =
		item.thumbnail === null ? update.is('thumbnail', null) : update.eq('thumbnail', item.thumbnail);
	const saved = await current.select('id').single();
	if (saved.error || !saved.data)
		throw new Error('Could not save the poster for this ' + type + '.');
	return result;
}
