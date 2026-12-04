import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanImportedDescription } from '../../src/lib/tv/imported-description';
import { fetchPlaylistMetadata } from '../../src/lib/server/youtube-playlist.server';

test('preserves the original language, punctuation and paragraphs while stripping metadata', () => {
	const heading = 'Drie dagen in Rotterdam — één camera, geen plan.';
	const last = 'De laatste sprong? Die bewaren we.';
	const raw = [
		heading,
		'',
		'Filmed & edited by Dani',
		'Film/Edit by Riley',
		'Cast & Crew:',
		'Camera: Riley',
		'Dani / Riley',
		'',
		last,
		'',
		'Soundtrack',
		'First track — Artist',
		'Second track — Artist',
		'',
		'Instagram @jumpflix',
		'More info: https://example.com/film',
		'https://example.com/film',
		'00:00 Intro',
		'#parkour #rotterdam'
	].join('\r\n');

	assert.equal(cleanImportedDescription(raw), `${heading}\n\n${last}`);
});

test('removes inline links and tags without dropping genuine prose', () => {
	assert.equal(
		cleanImportedDescription(
			'Music carried us through the night. We filmed in [Lisbon](https://example.com/map) #parkour\n' +
				'Coffee (https://example.com/cafe) came first. One cutoff () stayed in.\n' +
				'Filmed across three weekends, the edit follows the whole crew.'
		),
		'Music carried us through the night. We filmed in Lisbon\n' +
			'Coffee came first. One cutoff () stayed in.\n' +
			'Filmed across three weekends, the edit follows the whole crew.'
	);
	assert.equal(
		cleanImportedDescription('Directed by Aya\n[Follow us](https://example.com)\n@one @two\n#film'),
		''
	);
});

test('playlist metadata carries the original playlist description independently of episode blurbs', async (t) => {
	const description = 'Nous avons commencé à Paris.\n\nPuis nous sommes partis.';
	const playlistData = JSON.stringify({
		metadata: { playlistMetadataRenderer: { description } },
		header: { playlistHeaderRenderer: { ownerText: { runs: [{ text: 'Example crew' }] } } }
	});

	t.mock.method(
		globalThis,
		'fetch',
		async (url: string) =>
			new Response(
				url.includes('/feeds/')
					? '<feed><entry><yt:videoId>0123456789a</yt:videoId><title>Episode</title><media:description>Only this episode</media:description></entry></feed>'
					: `<title>Example playlist - YouTube</title><script>var ytInitialData = ${playlistData};</script>`
			)
	);

	const result = await fetchPlaylistMetadata('PL-example');
	assert.equal(result.description, description);
	assert.equal(result.channelName, 'Example crew');
	assert.equal(result.items[0]?.description, 'Only this episode');
});
