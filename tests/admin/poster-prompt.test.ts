import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { DEFAULT_POSTER_PROMPT, MAX_POSTER_PROMPT_LENGTH } from '../../src/lib/poster-prompt';
import { generatePoster } from '../../src/lib/server/generate-poster';
import { posterJobRequest, posterRequest } from '../../src/lib/server/poster-jobs';

const source = { slug: 'sprout-2025', videoId: 'rX6yJ2EoW1U' };
const custom = 'Warm sunlight through the trees.\nKeep the title "SPROUT".';

test('only refresh jobs accept a prompt and older clients can omit it', () => {
	const job = { refreshMovieId: 359 };
	assert.deepEqual(posterJobRequest.parse(job), job);
	assert.deepEqual(posterJobRequest.parse({ ...job, prompt: ' ' + custom + ' ' }), {
		...job,
		prompt: custom
	});
	for (const prompt of ['', '   ', 123, 'x'.repeat(MAX_POSTER_PROMPT_LENGTH + 1)]) {
		assert.equal(posterJobRequest.safeParse({ ...job, prompt }).success, false);
	}
	assert.ok(!('prompt' in posterJobRequest.parse({ ...source, prompt: custom })));
});

test('the generator sends the edited prompt once and preserves the default and title prompts', async (t) => {
	const thumbnail = await sharp({
		create: { width: 320, height: 180, channels: 3, background: '#123456' }
	})
		.jpeg()
		.toBuffer();
	const storage = {
		storageUrl: 'https://storage.example.test',
		publicUrl: 'https://cdn.example.test',
		accessKey: 'test'
	};
	const prompts: unknown[] = [];
	t.mock.method(globalThis, 'fetch', async (url: URL | RequestInfo, init?: RequestInit) => {
		if (String(url).startsWith('https://img.youtube.com/')) {
			return new Response(new Uint8Array(thumbnail), { headers: { 'content-type': 'image/jpeg' } });
		}
		if (init?.method === 'PUT') return new Response(null, { status: 201 });
		assert.ok(init?.body instanceof FormData);
		prompts.push(init.body.get('prompt'));
		return Response.json({ data: [{ b64_json: thumbnail.toString('base64') }] });
	});
	const input = posterRequest.parse(source);
	await generatePoster(input, storage, 'test', custom);
	await generatePoster(input, storage, 'test');
	await generatePoster({ ...input, title: 'SPROUT', includeTitle: true }, storage, 'test');
	assert.equal(prompts[0], custom);
	assert.equal(prompts[1], DEFAULT_POSTER_PROMPT);
	assert.match(String(prompts[2]), /include the movie title "SPROUT"/);
});
