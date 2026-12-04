import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import sharp from 'sharp';
import { isSignedPosterJob, posterRequest, signPosterJob } from '../../src/lib/server/poster-jobs';
import { uploadPoster } from '../../src/lib/server/poster-storage';

test('uploads a portrait WebP to Bunny with an immutable checksum-based URL', async (t) => {
	const image = await sharp({
		create: { width: 160, height: 90, channels: 3, background: '#ad1122' }
	})
		.png()
		.toBuffer();
	const storage = {
		storageUrl: 'https://storage.example.test/posters',
		publicUrl: 'https://cdn.example.test',
		accessKey: 'storage-secret'
	};
	const put = t.mock.method(
		globalThis,
		'fetch',
		async (url: URL | RequestInfo, init?: RequestInit) => {
			const headers = new Headers(init?.headers);
			const bytes = Buffer.from(init?.body as Uint8Array);
			const checksum = createHash('sha256').update(bytes).digest('hex');
			const { width, height, format } = await sharp(bytes).metadata();
			assert.deepEqual({ width, height, format }, { width: 1024, height: 1536, format: 'webp' });
			assert.equal(init?.method, 'PUT');
			assert.equal(headers.get('accesskey'), storage.accessKey);
			assert.equal(headers.get('checksum'), checksum.toUpperCase());
			assert.equal(
				String(url),
				`${storage.storageUrl}/images/posters/film-${checksum.slice(0, 20)}.webp`
			);
			return new Response(null, { status: 201 });
		}
	);
	const posterUrl = await uploadPoster(storage, image, 'film');
	assert.match(
		posterUrl,
		/^https:\/\/cdn\.example\.test\/images\/posters\/film-[0-9a-f]{20}\.webp$/
	);
	assert.equal(await uploadPoster(storage, image, 'film'), posterUrl);
	await assert.rejects(uploadPoster(storage, Buffer.from('not an image'), 'film'));
	assert.equal(put.mock.callCount(), 2);
});

test('validates poster input and signs each background job separately', () => {
	assert.ok(posterRequest.safeParse({ slug: 'film', videoId: 'L9oeU6FDYUE' }).success);
	assert.equal(posterRequest.safeParse({ slug: '../film', videoId: 'L9oeU6FDYUE' }).success, false);
	const id = '1'.repeat(64);
	const signature = signPosterJob(id, 'storage-secret');
	assert.ok(isSignedPosterJob(id, signature, 'storage-secret'));
	assert.equal(isSignedPosterJob('2'.repeat(64), signature, 'storage-secret'), false);
	assert.equal(isSignedPosterJob(id, 'bad', 'storage-secret'), false);
});
