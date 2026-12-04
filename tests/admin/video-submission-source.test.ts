import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	lookupSubmissionTitle,
	parseVideoSubmissionSource
} from '../../src/lib/server/video-submission-source';

const videoId = 'L9oeU6FDYUE';

test('identifies different YouTube URLs independently of their query parameters and titles', () => {
	for (const source of [
		`youtube.com/watch?v=${videoId}&list=PLabcdefghij`,
		`https://youtu.be/${videoId}?si=tracking`,
		`https://m.youtube.com/shorts/${videoId}`,
		`https://www.youtube-nocookie.com/embed/${videoId}`
	]) {
		assert.equal(parseVideoSubmissionSource(source)?.key, `youtube:${videoId}`);
	}
	assert.equal(
		parseVideoSubmissionSource('https://youtube.com/playlist?list=PLabcdefghij')?.key,
		'playlist:PLabcdefghij'
	);
	assert.equal(
		parseVideoSubmissionSource('https://example.test/a?utm_source=x&part=2')?.key,
		'https://example.test/a?part=2'
	);
	assert.equal(
		parseVideoSubmissionSource('https://example.test/a?part=3')?.key,
		'https://example.test/a?part=3'
	);
	assert.equal(
		parseVideoSubmissionSource('https://someone:password@youtube.com/watch?v=example'),
		null
	);
});

test('preserves the Vimeo share URL while deduplicating alternate Vimeo links', async (t) => {
	const source = parseVideoSubmissionSource('https://vimeo.com/123456789/abcde12345');
	assert.ok(source);
	assert.equal(
		source.key,
		parseVideoSubmissionSource('https://player.vimeo.com/video/123456789?h=abcde12345')?.key
	);
	t.mock.method(globalThis, 'fetch', async (input: URL) => {
		assert.equal(input.hostname, 'vimeo.com');
		assert.equal(input.searchParams.get('url'), source.url);
		return Response.json({ title: 'Vimeo &amp; Parkour' });
	});
	assert.equal(await lookupSubmissionTitle(source), 'Vimeo & Parkour');
});

test('uses the public watch title when YouTube blocks oEmbed and skips unsupported hosts', async (t) => {
	const source = parseVideoSubmissionSource(`https://youtu.be/${videoId}`);
	assert.ok(source);
	const fetch = t.mock.method(globalThis, 'fetch', async (input: string | URL) =>
		new URL(input).pathname === '/oembed'
			? new Response(null, { status: 401 })
			: new Response(
					`ytInitialPlayerResponse = {"videoDetails":{"videoId":"${videoId}","title":"From the watch page"}};`
				)
	);
	assert.equal(await lookupSubmissionTitle(source), 'From the watch page');
	const unsupported = parseVideoSubmissionSource('https://example.test/video');
	assert.ok(unsupported);
	assert.equal(await lookupSubmissionTitle(unsupported), null);
	assert.equal(fetch.mock.callCount(), 2);
});
