import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { POSTER_PATH, POSTER_WIDTH, posterSources } from '../tv/poster-variants';

export const MAX_POSTER_BYTES = 4 * 1024 * 1024;

export function posterStorage(env = process.env) {
	const storageUrl = env.BUNNY_POSTER_STORAGE_URL?.trim();
	const publicUrl = env.BUNNY_POSTER_PUBLIC_URL?.trim();
	const accessKey = env.BUNNY_POSTER_ACCESS_KEY?.trim();
	return storageUrl && publicUrl && accessKey ? { storageUrl, publicUrl, accessKey } : null;
}

type PosterStorage = NonNullable<ReturnType<typeof posterStorage>>;

async function putPoster(storage: PosterStorage, path: string, webp: Buffer, checksum: string) {
	const response = await fetch(`${storage.storageUrl.replace(/\/$/, '')}${path}`, {
		method: 'PUT',
		headers: {
			AccessKey: storage.accessKey,
			Checksum: checksum.toUpperCase(),
			'Content-Type': 'image/webp'
		},
		body: new Uint8Array(webp),
		redirect: 'error',
		signal: AbortSignal.timeout(15_000)
	});
	if (!response.ok) throw new Error(`Poster upload failed (HTTP ${response.status}).`);
}

export async function uploadPosterVariants(storage: PosterStorage, path: string, original: Buffer) {
	const image = sharp(original, { limitInputPixels: 40_000_000 });
	const { variants, fullWidth } = posterSources(path);
	if ((await image.metadata()).width !== fullWidth)
		throw new Error('Unexpected original poster width.');
	return Promise.all(
		variants.map(async ({ src, width }) => {
			const webp = await image.clone().resize({ width }).webp({ quality: 82 }).toBuffer();
			const checksum = createHash('sha256').update(webp).digest('hex');
			await putPoster(storage, src, webp, checksum);
			return { path: src, width, checksum, bytes: webp.length };
		})
	);
}

export async function uploadPoster(storage: PosterStorage, input: Buffer, slug: string) {
	const image = sharp(input, { limitInputPixels: 40_000_000 });
	const { format } = await image.metadata();
	if (!format || !['jpeg', 'png', 'webp'].includes(format)) {
		throw new Error('Unsupported poster image format.');
	}
	const webp = await image
		.rotate()
		.resize(POSTER_WIDTH, 1536, { fit: 'cover' })
		.webp({ quality: 92 })
		.toBuffer();
	const checksum = createHash('sha256').update(webp).digest('hex');
	const path = `${POSTER_PATH}${slug}-${checksum.slice(0, 20)}.webp`;
	await uploadPosterVariants(storage, path, webp);
	await putPoster(storage, path, webp, checksum);
	return `${storage.publicUrl.replace(/\/$/, '')}${path}`;
}
