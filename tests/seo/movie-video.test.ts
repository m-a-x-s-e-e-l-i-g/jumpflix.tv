import assert from 'node:assert/strict';
import test from 'node:test';
import {
	buildMovieVideoSchema,
	movieVideoSource,
	storedVideoDate
} from '../../src/lib/tv/video-discovery';
import {
	fetchMovieVideoMetadata,
	fetchYouTubeImportMetadata,
	youtubeUploadDate,
	vimeoUploadDate
} from '../../src/lib/server/video-metadata';
import { verifiedDate } from '../../src/lib/seo';
import type { Movie } from '../../src/lib/tv/types';

const movie: Movie = {
	id: 1,
	slug: 'jump-london-2003',
	type: 'movie',
	title: 'Jump London',
	year: '2003',
	videoId: 'l8fSXGP9wvQ',
	thumbnail: '/images/posters/jump-london-2003.webp',
	duration: '49m'
};
const upload = '2012-09-02T12:23:24.000Z'; // Verified read-only provider sample, 2026-10-07.
const html = (id: string, dates: object) =>
	`var ytInitialPlayerResponse = ${JSON.stringify({
		videoDetails: { videoId: id, title: 'Braces { and escaped "quotes" }' },
		microformat: { playerMicroformatRenderer: dates }
	})}; var next = {};`;

test('provider upload date is imported, rather than release year or publish fallback', async () => {
	const metadata = await fetchMovieVideoMetadata(
		movie,
		async () => new Response(html(movie.videoId!, { uploadDate: upload }))
	);
	assert.deepEqual(metadata, { sourceKey: `youtube/${movie.videoId}`, publishedAt: upload });
	assert.equal(
		youtubeUploadDate(html('2TJurAP9l-Q', { uploadDate: upload }), movie.videoId!),
		undefined
	);
	assert.equal(
		youtubeUploadDate(html(movie.videoId!, { publishDate: '2003-01-01' }), movie.videoId!),
		undefined
	);
	assert.equal(youtubeUploadDate('unavailable or consent page', movie.videoId!), undefined);
});

test('Add Movie imports full YouTube metadata when the watch response matches the requested video', async () => {
	const id = movie.videoId!;
	const metadata = await fetchYouTubeImportMetadata(id, async (input) => {
		assert.equal(new URL(String(input)).pathname, '/watch');
		return new Response(html(id, { uploadDate: upload }));
	});
	assert.equal(metadata?.title, 'Braces { and escaped "quotes" }');
	assert.equal(metadata?.publishedAt, upload);
	assert.equal(metadata?.partial, false);
});

test('Add Movie prefers the YouTube Data API when a server key is configured', async () => {
	const id = movie.videoId!;
	const metadata = await fetchYouTubeImportMetadata(
		id,
		async (input, init) => {
			const url = new URL(String(input));
			assert.equal(url.origin + url.pathname, 'https://www.googleapis.com/youtube/v3/videos');
			assert.equal(url.searchParams.get('id'), id);
			assert.equal(url.searchParams.get('part'), 'snippet,contentDetails');
			assert.equal(url.searchParams.has('key'), false);
			assert.equal(new Headers(init?.headers).get('x-goog-api-key'), 'test-key');
			return Response.json({
				items: [
					{
						id,
						snippet: {
							title: '"Example" & edit',
							description: 'Original overview.\n\nShot in London.',
							channelTitle: 'Example crew',
							publishedAt: upload
						},
						contentDetails: { duration: 'P1DT2H3M4S' }
					}
				]
			});
		},
		'test-key'
	);
	assert.deepEqual(metadata, {
		title: '"Example" & edit',
		description: 'Original overview.\n\nShot in London.',
		author: 'Example crew',
		lengthSeconds: 93784,
		publishedAt: upload,
		partial: false
	});
});

test('Add Movie still uses full watch-page metadata when the Data API has no matching video', async () => {
	const id = movie.videoId!;
	const hosts: string[] = [];
	const metadata = await fetchYouTubeImportMetadata(
		id,
		async (input) => {
			const { host } = new URL(String(input));
			hosts.push(host);
			return host === 'www.googleapis.com'
				? Response.json({ items: [{ id: '2TJurAP9l-Q', snippet: { title: 'Wrong video' } }] })
				: new Response(html(id, { uploadDate: upload }));
		},
		'test-key'
	);
	assert.deepEqual(hosts, ['www.googleapis.com', 'www.youtube.com']);
	assert.equal(metadata?.title, 'Braces { and escaped "quotes" }');
	assert.equal(metadata?.partial, false);
});

test('Add Movie falls back to oEmbed when the YouTube watch page contains no video details', async () => {
	const id = movie.videoId!;
	const metadata = await fetchYouTubeImportMetadata(id, async (input) => {
		const url = new URL(String(input));
		if (url.pathname === '/watch') {
			return new Response(
				'<script>var ytInitialPlayerResponse = {"playabilityStatus":{"status":"LOGIN_REQUIRED"}};</script>'
			);
		}
		assert.equal(url.pathname, '/oembed');
		assert.equal(url.searchParams.get('url'), `https://www.youtube.com/watch?v=${id}`);
		return Response.json({ title: '&quot;Example&quot; &amp; edit', author_name: 'Example crew' });
	});
	assert.deepEqual(metadata, {
		title: '"Example" & edit',
		description: '',
		author: 'Example crew',
		lengthSeconds: 0,
		publishedAt: '',
		partial: true
	});
});

test('Add Movie leaves an unavailable video unfilled if neither YouTube response has usable details', async () => {
	const metadata = await fetchYouTubeImportMetadata(movie.videoId!, async (input) => {
		return new URL(String(input)).pathname === '/watch'
			? new Response(html('2TJurAP9l-Q', { uploadDate: upload }))
			: new Response(null, { status: 404 });
	});
	assert.equal(metadata, null);
});

test('Vimeo dates require the matching video and preserve its calendar date', () => {
	assert.equal(
		vimeoUploadDate({ video_id: 12345, upload_date: '2020-09-21 11:30:20' }, '12345'),
		'2020-09-21T00:00:00.000Z'
	);
	assert.equal(vimeoUploadDate({ video_id: 54321, upload_date: '2020-09-21' }, '12345'), undefined);
	for (const invalid of ['2020', '2024-02-30', '2020-99-21', 'nonsense'])
		assert.equal(verifiedDate(invalid), undefined);
});

test('source-bound metadata stops emitting a date after the playback source changes', () => {
	const metadata = { sourceKey: `youtube/${movie.videoId}`, publishedAt: upload };
	assert.equal(storedVideoDate(movie, metadata), upload);
	assert.equal(storedVideoDate({ ...movie, videoId: '2TJurAP9l-Q' }, metadata), undefined);
	assert.equal(
		storedVideoDate({ ...movie, streamUrl: 'https://example.com/new.m3u8' }, metadata),
		undefined
	);
	assert.equal(storedVideoDate(movie, { ...metadata, publishedAt: '2003' }), undefined);
});

test('VideoObject links the playback source to the canonical film and verified upload date', () => {
	const schema = buildMovieVideoSchema(
		{ ...movie, publishedAt: upload },
		'https://www.jumpflix.tv'
	);
	assert.equal(schema?.uploadDate, upload);
	assert.equal(schema?.embedUrl, movieVideoSource(movie)?.embedUrl);
	assert.equal(schema?.['@id'], 'https://www.jumpflix.tv/movie/jump-london-2003#video');
	assert.equal(schema?.about['@id'], 'https://www.jumpflix.tv/movie/jump-london-2003#movie');
	assert.equal(schema?.duration, 'PT49M');
	assert.equal(buildMovieVideoSchema(movie, 'https://www.jumpflix.tv'), null);
	assert.equal(
		buildMovieVideoSchema(
			{ ...movie, publishedAt: upload, thumbnail: undefined },
			'https://www.jumpflix.tv'
		),
		null
	);
});

test('paid, unavailable and invalid sources expose no VideoObject source', () => {
	for (const item of [
		{ ...movie, paid: true },
		{ ...movie, availabilityStatus: 'unavailable' as const },
		{ ...movie, videoId: 'invalid' },
		{ ...movie, streamUrl: 'javascript:alert(1)' }
	]) {
		assert.equal(movieVideoSource(item), null);
		assert.equal(
			buildMovieVideoSchema({ ...item, publishedAt: upload }, 'https://www.jumpflix.tv'),
			null
		);
	}
});

test('provider IDs, unlisted Vimeo hashes and direct HLS sources keep their actual URLs', () => {
	assert.equal(
		movieVideoSource({ ...movie, videoId: 'https://youtu.be/l8fSXGP9wvQ' })?.embedUrl,
		'https://www.youtube.com/embed/l8fSXGP9wvQ'
	);
	assert.equal(
		movieVideoSource({ ...movie, videoId: undefined, vimeoId: '12345/abcdef' })?.embedUrl,
		'https://player.vimeo.com/video/12345?h=abcdef'
	);
	const stream = { ...movie, streamUrl: 'https://example.com/film.m3u8', publishedAt: upload };
	assert.equal(
		buildMovieVideoSchema(stream, 'https://www.jumpflix.tv')?.contentUrl,
		stream.streamUrl
	);
	assert.equal(buildMovieVideoSchema(stream, 'https://www.jumpflix.tv')?.embedUrl, undefined);
});
