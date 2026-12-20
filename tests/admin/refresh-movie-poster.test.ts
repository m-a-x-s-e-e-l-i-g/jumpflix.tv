import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/supabase/types';
import { posterJobRequest } from '../../src/lib/server/poster-jobs';
import { refreshMoviePoster } from '../../src/lib/server/refresh-movie-poster';

const sprout = {
	slug: 'sprout-2025',
	video_id: 'rX6yJ2EoW1U',
	thumbnail: 'https://example.test/old.webp'
};
const replacement = { posterUrl: 'https://example.test/new.webp' };

function database(fetch: typeof globalThis.fetch) {
	return createClient<Database>('https://db.example.test', 'test', {
		auth: { persistSession: false },
		global: { fetch }
	});
}

test('refresh jobs take a movie ID and regular poster jobs remain previews', () => {
	assert.deepEqual(posterJobRequest.parse({ refreshMovieId: 359 }), { refreshMovieId: 359 });
	assert.equal(posterJobRequest.safeParse({ refreshMovieId: -1 }).success, false);
	const preview = posterJobRequest.parse({ slug: sprout.slug, videoId: sprout.video_id });
	assert.ok(!('refreshMovieId' in preview));
});

test('refresh uses the stored video and only saves over the original poster', async () => {
	const methods: string[] = [];
	const db = database(async (url, init) => {
		const { pathname, searchParams } = new URL(String(url));
		assert.equal(pathname, '/rest/v1/media_items');
		assert.equal(searchParams.get('id'), 'eq.359');
		assert.equal(searchParams.get('type'), 'eq.movie');
		methods.push(init!.method!);
		if (init?.method === 'GET') return Response.json(sprout);
		assert.equal(searchParams.get('thumbnail'), 'eq.' + sprout.thumbnail);
		assert.equal(searchParams.get('video_id'), 'eq.' + sprout.video_id);
		assert.equal(searchParams.get('slug'), 'eq.' + sprout.slug);
		assert.deepEqual(JSON.parse(String(init?.body)), {
			thumbnail: replacement.posterUrl,
			blurhash: null
		});
		return Response.json({ id: 359 });
	});
	const result = await refreshMoviePoster(db, 359, async (input) => {
		assert.equal(input.videoId, sprout.video_id);
		assert.equal(input.slug, sprout.slug);
		assert.equal(input.includeTitle, false);
		return replacement;
	});
	assert.deepEqual(methods, ['GET', 'PATCH']);
	assert.deepEqual(result, replacement);
});

test('generation failures leave the original intact and stale updates do not report success', async () => {
	let writes = 0;
	const db = database(async (_, init) => {
		if (init?.method === 'GET') return Response.json(sprout);
		writes++;
		return Response.json({ message: 'No matching movie' }, { status: 406 });
	});
	await assert.rejects(
		refreshMoviePoster(db, 359, async () => {
			throw new Error('Generation failed');
		}),
		/Generation failed/
	);
	assert.equal(writes, 0);
	await assert.rejects(
		refreshMoviePoster(db, 359, async () => replacement),
		/Could not save/
	);
	assert.equal(writes, 1);
});
