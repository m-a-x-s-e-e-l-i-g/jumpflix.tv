import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/supabase/types';
import { posterJobRequest } from '../../src/lib/server/poster-jobs';
import { refreshCatalogPoster } from '../../src/lib/server/refresh-catalog-poster';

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
	const result = await refreshCatalogPoster(db, 359, 'movie', async (input) => {
		assert.equal(input.videoId, sprout.video_id);
		assert.equal(input.slug, sprout.slug);
		assert.equal(input.includeTitle, false);
		return replacement;
	});
	assert.deepEqual(methods, ['GET', 'PATCH']);
	assert.deepEqual(result, replacement);
});

const externalFilm = {
	slug: 'repentance-2026',
	video_id: null,
	thumbnail: 'https://jumpflix-posters.b-cdn.net/images/posters/repentance-2026.webp'
};

test('a film without YouTube can refresh from its saved artwork without changing playback', async () => {
	const db = database(async (url, init) => {
		const { searchParams } = new URL(String(url));
		assert.equal(searchParams.get('id'), 'eq.363');
		assert.equal(searchParams.get('type'), 'eq.movie');
		if (init?.method === 'GET') return Response.json(externalFilm);
		assert.equal(init?.method, 'PATCH');
		assert.equal(searchParams.get('video_id'), 'is.null');
		assert.equal(searchParams.get('thumbnail'), 'eq.' + externalFilm.thumbnail);
		assert.deepEqual(JSON.parse(String(init.body)), {
			thumbnail: replacement.posterUrl,
			blurhash: null
		});
		return Response.json({ id: 363 });
	});
	const result = await refreshCatalogPoster(db, 363, 'movie', async (input) => {
		assert.equal(input.slug, externalFilm.slug);
		assert.equal(input.thumbnailUrl, externalFilm.thumbnail);
		assert.equal(input.videoId, undefined);
		return replacement;
	});
	assert.deepEqual(result, replacement);
});

test('missing artwork and third-party pages cannot be used as poster references', async () => {
	for (const thumbnail of [null, 'https://thecommons.boston/?pop=videos&post_id=12147']) {
		const db = database(async (_, init) => {
			assert.equal(init?.method, 'GET');
			return Response.json({ ...externalFilm, thumbnail });
		});
		await assert.rejects(
			refreshCatalogPoster(db, 363, 'movie', async () => assert.fail('no reference')),
			/source not found/
		);
	}
});

test('generation failures leave the original intact and stale updates do not report success', async () => {
	let writes = 0;
	const db = database(async (_, init) => {
		if (init?.method === 'GET') return Response.json(sprout);
		writes++;
		return Response.json({ message: 'No matching movie' }, { status: 406 });
	});
	await assert.rejects(
		refreshCatalogPoster(db, 359, 'movie', async () => {
			throw new Error('Generation failed');
		}),
		/Generation failed/
	);
	assert.equal(writes, 0);
	await assert.rejects(
		refreshCatalogPoster(db, 359, 'movie', async () => replacement),
		/Could not save/
	);
	assert.equal(writes, 1);
});

test('series refresh uses the first playable episode and updates only the series poster', async () => {
	const job = { refreshSeriesId: 361, prompt: 'Warm sunlight' };
	assert.deepEqual(posterJobRequest.parse(job), job);
	assert.equal(posterJobRequest.safeParse({ ...job, videoId: sprout.video_id }).success, false);
	assert.equal(posterJobRequest.safeParse({ ...job, refreshMovieId: 359 }).success, false);
	const db = database(async (url, init) => {
		const { pathname, searchParams } = new URL(String(url));
		if (pathname.endsWith('/series_seasons')) {
			assert.equal(searchParams.get('series_id'), 'eq.361');
			assert.equal(searchParams.get('order'), 'season_number.asc');
			return Response.json([
				{ series_episodes: [{ episode_number: 1, video_id: null }] },
				{
					series_episodes: [
						{ episode_number: 2, video_id: 'XhF4XU1CXcY' },
						{ episode_number: 1, video_id: '32OZOJdqmHU' }
					]
				}
			]);
		}
		assert.equal(pathname, '/rest/v1/media_items');
		assert.equal(searchParams.get('type'), 'eq.series');
		assert.equal(searchParams.get('id'), 'eq.361');
		if (init?.method === 'GET')
			return Response.json({ slug: 'road-2-50-2026', video_id: null, thumbnail: null });
		assert.equal(searchParams.get('thumbnail'), 'is.null');
		assert.equal(searchParams.get('slug'), 'eq.road-2-50-2026');
		assert.deepEqual(JSON.parse(String(init?.body)), {
			thumbnail: replacement.posterUrl,
			blurhash: null
		});
		return Response.json({ id: 361 });
	});
	assert.deepEqual(
		await refreshCatalogPoster(db, 361, 'series', async (input) => {
			assert.equal(input.slug, 'road-2-50-2026');
			assert.equal(input.videoId, '32OZOJdqmHU');
			return replacement;
		}),
		replacement
	);
});

test('missing or changed series episodes cannot replace the poster', async () => {
	let video: string | null = null;
	const db = database(async (url, init) => {
		assert.equal(init?.method, 'GET');
		return String(url).includes('series_seasons')
			? Response.json([{ series_episodes: [{ episode_number: 1, video_id: video }] }])
			: Response.json({ ...sprout, video_id: null });
	});
	await assert.rejects(
		refreshCatalogPoster(db, 361, 'series', async () => assert.fail('no source')),
		/source not found/
	);
	video = '32OZOJdqmHU';
	await assert.rejects(
		refreshCatalogPoster(db, 361, 'series', async () => {
			video = 'XhF4XU1CXcY';
			return replacement;
		}),
		/episode changed/
	);
});

test('an empty series can use its stored playlist for a manual refresh', async (t) => {
	const db = database(async (url, init) => {
		if (String(url).includes('series_seasons')) {
			return Response.json([{ playlist_id: 'PLLXuw4t9trw8', series_episodes: [] }]);
		}
		return Response.json(init?.method === 'GET' ? { ...sprout, video_id: null } : { id: 361 });
	});
	let requests = 0;
	t.mock.method(globalThis, 'fetch', async (url: string) => {
		assert.equal(new URL(url).searchParams.get('playlist_id'), 'PLLXuw4t9trw8');
		requests++;
		return new Response(
			'<entry><title>Episode 2</title><yt:videoId>XhF4XU1CXcY</yt:videoId></entry>'
		);
	});
	await refreshCatalogPoster(db, 361, 'series', async (input) => {
		assert.equal(input.videoId, 'XhF4XU1CXcY');
		return replacement;
	});
	assert.equal(requests, 1);
});
