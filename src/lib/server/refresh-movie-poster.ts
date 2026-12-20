import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../supabase/types';
import { posterRequest, type PosterRequest, type PosterResult } from './poster-jobs';

export async function refreshMoviePoster(
	db: SupabaseClient<Database>,
	movieId: number,
	generate: (input: PosterRequest) => Promise<PosterResult>
) {
	const { data: movie, error } = await db
		.from('media_items')
		.select('slug, video_id, thumbnail')
		.eq('id', movieId)
		.eq('type', 'movie')
		.single();
	if (error || !movie?.video_id) throw new Error('Movie or YouTube source not found.');

	const input = posterRequest.parse({ slug: movie.slug, videoId: movie.video_id });
	const result = await generate(input);

	// Don't replace a poster or video another admin changed while generation ran.
	const update = db
		.from('media_items')
		.update({ thumbnail: result.posterUrl, blurhash: null })
		.eq('id', movieId)
		.eq('type', 'movie')
		.eq('slug', movie.slug)
		.eq('video_id', movie.video_id);
	const current =
		movie.thumbnail === null
			? update.is('thumbnail', null)
			: update.eq('thumbnail', movie.thumbnail);
	const saved = await current.select('id').single();
	if (saved.error || !saved.data) throw new Error('Could not save the poster for this movie.');
	return result;
}
