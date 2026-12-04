import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import sharp from 'sharp';
import { isSignedPosterJob, posterRequest, signPosterJob } from '../../src/lib/server/poster-jobs';
import { uploadPoster } from '../../src/lib/server/poster-storage';
import {
	BUNNY_POSTER_BASE,
	posterSources,
	responsivePoster
} from '../../src/lib/tv/poster-variants';

test('uploads responsive WebPs before publishing the checksum-based original', async (t) => {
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
	const uploaded: { url: string; width: number }[] = [];
	const put = t.mock.method(
		globalThis,
		'fetch',
		async (url: URL | RequestInfo, init?: RequestInit) => {
			const headers = new Headers(init?.headers);
			const bytes = Buffer.from(init?.body as Uint8Array);
			const checksum = createHash('sha256').update(bytes).digest('hex');
			const { width, height, format } = await sharp(bytes).metadata();
			assert.equal(format, 'webp');
			assert.equal(height, width * 1.5);
			assert.equal(init?.method, 'PUT');
			assert.equal(headers.get('accesskey'), storage.accessKey);
			assert.equal(headers.get('checksum'), checksum.toUpperCase());
			uploaded.push({ url: String(url), width });
			if (width === 1024) {
				assert.equal(
					String(url),
					`${storage.storageUrl}/images/posters/film-${checksum.slice(0, 20)}.webp`
				);
			}
			return new Response(null, { status: 201 });
		}
	);
	const posterUrl = await uploadPoster(storage, image, 'film');
	assert.match(
		posterUrl,
		/^https:\/\/cdn\.example\.test\/images\/posters\/film-[0-9a-f]{20}\.webp$/
	);
	const original = { url: posterUrl.replace(storage.publicUrl, storage.storageUrl), width: 1024 };
	const { variants } = posterSources(original.url);
	assert.deepEqual(uploaded.at(-1), original);
	assert.deepEqual(
		uploaded.slice(0, -1).sort((a, b) => a.width - b.width),
		variants.map(({ src, width }) => ({ url: src, width }))
	);
	assert.equal(await uploadPoster(storage, image, 'film'), posterUrl);
	await assert.rejects(uploadPoster(storage, Buffer.from('not an image'), 'film'));
	assert.equal(put.mock.callCount(), (variants.length + 1) * 2);
});

test('declares accurate srcset widths even when a legacy poster is smaller than the upload standard', () => {
	const original = `${BUNNY_POSTER_BASE}join-or-die-seneca-schwartz-parkour-documentary.webp`;
	const { srcset, sizes } = responsivePoster(original, '200px');
	assert.deepEqual(
		srcset?.split(', ').map((candidate) => candidate.split(' ').at(-1)),
		['160w', '256w', '300w']
	);
	assert.equal(sizes, '200px');
	assert.deepEqual(responsivePoster('https://example.test/other.webp', '200px'), {});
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
