import assert from 'node:assert/strict';
import test from 'node:test';
import { externalFilmDefaults } from '../../src/lib/movie-source';
import { parseMovieSource } from '../../src/lib/server/movie-source';
import { resolveMoviePlaybackSource } from '../../src/lib/tv/playback-source';

const commons = 'https://thecommons.boston/?pop=videos&post_id=12147';

function parse(fields: Record<string, string>) {
	const form = new FormData();
	for (const [name, value] of Object.entries(fields)) form.set(name, value);
	return parseMovieSource(form);
}

test('The Commons film links keep their post ID, provider name and paid default without playback', () => {
	const defaults = externalFilmDefaults(commons);
	assert.deepEqual(defaults, { provider: 'The Commons', paid: true });
	const source = parse({
		external_only: 'true',
		external_url: commons,
		provider: defaults.provider,
		stream_url: commons,
		video_id: 'L9oeU6FDYUE',
		vimeo_id: '12345'
	});
	assert.deepEqual(source, {
		provider: 'The Commons',
		external_url: commons,
		video_id: null,
		vimeo_id: null,
		stream_url: null
	});
	assert.equal(
		resolveMoviePlaybackSource({
			videoId: source.video_id ?? undefined,
			vimeoId: source.vimeo_id ?? undefined,
			streamUrl: source.stream_url ?? undefined
		}),
		null
	);
});

test('other external pages use the site name by default and allow custom providers', () => {
	const link = 'https://www.example.org/watch/123?film=1';
	assert.deepEqual(externalFilmDefaults(link), { provider: 'example.org', paid: false });
	assert.equal(parse({ external_only: 'true', external_url: link })?.provider, 'example.org');
	assert.equal(
		parse({ external_only: 'true', external_url: link, provider: 'Vimeo' })?.provider,
		'Vimeo'
	);
});

test('external links require a web URL without credentials', () => {
	for (const external_url of [
		'',
		'not a URL',
		'javascript:alert(1)',
		'https://me:password@example.org/'
	]) {
		assert.equal(parse({ external_only: 'true', external_url }), null);
	}
});

test('playable film sources retain their original handling', () => {
	for (const [stream_url, provider] of [
		['https://example.org/a.m3u8?token=test', 'hls'],
		['https://video.b-cdn.net/abc', 'bunny'],
		['https://example.org/a.MP4#t=10', 'direct']
	]) {
		assert.equal(externalFilmDefaults(stream_url), null);
		const source = parse({ stream_url });
		assert.equal(source?.provider, provider);
		assert.equal(source?.stream_url, stream_url);
	}
	assert.equal(parse({ video_id: 'L9oeU6FDYUE' })?.provider, 'youtube');
	assert.equal(parse({ vimeo_id: '12345' })?.provider, 'vimeo');
});
