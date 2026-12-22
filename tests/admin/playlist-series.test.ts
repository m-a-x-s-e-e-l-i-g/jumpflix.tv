import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeasonDrafts, preparePlaylistSeasons } from '../../src/lib/server/playlist-series';
import {
	fetchPlaylistMetadata,
	fetchPlaylistItems
} from '../../src/lib/server/youtube-playlist.server';

const playlistId = 'PLLXuw4t9trw8';
const first = { id: '32OZOJdqmHU', title: 'Episode 1', publishedAt: '2026-09-18T19:48:05+00:00' };
const second = { id: 'XhF4XU1CXcY', title: 'Episode 2', publishedAt: '2026-11-16T17:15:06Z' };

function drafts(...seasons: unknown[]) {
	const form = new FormData();
	form.set('seasons_json', JSON.stringify(seasons));
	return parseSeasonDrafts(form);
}

test('a failed feed falls back to playable videos belonging to this playlist only', async (t) => {
	const video = (item: typeof first, list = playlistId) => ({
		lockupViewModel: {
			metadata: { lockupMetadataViewModel: { title: { content: item.title } } },
			rendererContext: {
				commandContext: {
					onTap: {
						innertubeCommand: {
							watchEndpoint: { playlistId: list, videoId: item.id }
						}
					}
				}
			}
		}
	});
	const data = [video(first, 'another-list'), video(second), video(first), video(second)];
	t.mock.method(globalThis, 'fetch', async (url: string) =>
		url.includes('/feeds/')
			? new Response('', { status: 503 })
			: new Response(
					'<title>Road 2-50 - YouTube</title><script>var ytInitialData = ' +
						JSON.stringify({ contents: data }) +
						';</script>'
				)
	);
	const meta = await fetchPlaylistMetadata(playlistId);
	assert.equal(meta.title, 'Road 2-50');
	assert.deepEqual(
		meta.items.map((i) => i.id),
		[second.id, first.id]
	);
	assert.deepEqual(await fetchPlaylistItems(playlistId), meta.items);
});

test('preview survives a provider outage and retains ordering, exclusions and safe thumbnails', async () => {
	const preview = [
		second,
		{ id: '12345678901', title: 'Skip' },
		{ ...first, thumbnail: 'https://example.test/other' }
	];
	const seasons = drafts({
		playlistId,
		preview,
		episodeOrder: 'oldest',
		excludedVideoIds: ['12345678901']
	});
	const [season] = await preparePlaylistSeasons(seasons, async () =>
		assert.fail('must not refetch')
	);
	assert.deepEqual(
		season.episodes.map((e) => [e.episode_number, e.video_id]),
		[
			[1, first.id],
			[2, second.id]
		]
	);
	assert.equal(season.episodes[0].thumbnail, 'https://i.ytimg.com/vi/32OZOJdqmHU/hqdefault.jpg');
	assert.equal(season.episodes[0].published_at, first.publishedAt);
});

test('a bad, empty or unavailable season prevents saving the whole series', async () => {
	const valid = { playlistId, preview: [first] };
	assert.deepEqual(drafts(valid, { playlistId: '' }), []);
	assert.deepEqual(drafts({ ...valid, preview: [{ id: 'bad', title: 'Bad' }] }), []);
	await assert.rejects(
		preparePlaylistSeasons(drafts({ ...valid, excludedVideoIds: [first.id] })),
		/season 1/
	);
	const seasons = drafts(valid, { playlistId: 'PLadditional' });
	await assert.rejects(
		preparePlaylistSeasons(seasons, async () => []),
		/season 2/
	);
	await assert.rejects(
		preparePlaylistSeasons(seasons, async () => {
			throw Error('HTTP 503');
		}),
		/season 2/
	);
});
