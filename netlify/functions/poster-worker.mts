import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/supabase/types';
import { refreshMoviePoster } from '../../src/lib/server/refresh-movie-poster';
import { generatePoster } from '../../src/lib/server/generate-poster';
import {
	isSignedPosterJob,
	posterJobId,
	posterJobs,
	type PosterJob
} from '../../src/lib/server/poster-jobs';
import { posterStorage } from '../../src/lib/server/poster-storage';

export const config = { background: true };

export default async function (request: Request) {
	const storage = posterStorage();
	const apiKey = process.env.OPENAI_API_KEY?.trim();
	const id = posterJobId.safeParse(await request.text());
	const signature = request.headers.get('x-poster-job-signature') ?? '';
	if (
		request.method !== 'POST' ||
		!storage ||
		!apiKey ||
		!id.success ||
		!isSignedPosterJob(id.data, signature, storage.accessKey)
	) {
		return new Response(null, { status: 403 });
	}

	const store = posterJobs();
	const job = await store.getWithMetadata(id.data, { type: 'json' });
	const value = job?.data as PosterJob | undefined;
	if (!job?.etag || value?.state !== 'queued') return new Response(null, { status: 204 });
	const lease = await store.setJSON(
		id.data,
		{ ...value, state: 'running', updatedAt: Date.now() },
		{ onlyIfMatch: job.etag }
	);
	if (!lease.modified) return new Response(null, { status: 204 });

	let outcome: PosterJob;
	try {
		if ('refreshMovieId' in value.input) {
			const { refreshMovieId, prompt } = value.input;
			const db = createClient<Database>(
				process.env.PUBLIC_SUPABASE_URL ?? '',
				process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
				{ auth: { persistSession: false } }
			);
			const result = await refreshMoviePoster(db, refreshMovieId, (input) =>
				generatePoster(input, storage, apiKey, prompt)
			);
			outcome = { state: 'ready', result, refreshedMovieId: refreshMovieId };
		} else {
			outcome = { state: 'ready', result: await generatePoster(value.input, storage, apiKey) };
		}
	} catch (error) {
		console.error(
			'Poster generation failed',
			error instanceof Error ? error.message : 'Unknown error'
		);
		outcome = {
			state: 'failed',
			message:
				'refreshMovieId' in value.input
					? 'Could not refresh the poster. Reload the movie and try again.'
					: 'Could not generate the poster. Try again or upload an image.'
		};
	}
	await store.setJSON(id.data, outcome, { onlyIfMatch: lease.etag });
	return new Response(null, { status: 204 });
}
