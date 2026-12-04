import { createHash } from 'node:crypto';
import sharp from 'sharp';

export const MAX_POSTER_BYTES = 4 * 1024 * 1024;

export function posterStorage(env = process.env) {
	const storageUrl = env.BUNNY_POSTER_STORAGE_URL?.trim();
	const publicUrl = env.BUNNY_POSTER_PUBLIC_URL?.trim();
	const accessKey = env.BUNNY_POSTER_ACCESS_KEY?.trim();
	return storageUrl && publicUrl && accessKey ? { storageUrl, publicUrl, accessKey } : null;
}

export async function uploadPoster(
	storage: NonNullable<ReturnType<typeof posterStorage>>,
	input: Buffer,
	slug: string
) {
	const image = sharp(input, { limitInputPixels: 40_000_000 });
	const { format } = await image.metadata();
	if (!format || !['jpeg', 'png', 'webp'].includes(format)) {
		throw new Error('Unsupported poster image format.');
	}
	const webp = await image
		.rotate()
		.resize(1024, 1536, { fit: 'cover' })
		.webp({ quality: 92 })
		.toBuffer();
	const checksum = createHash('sha256').update(webp).digest('hex');
	const path = `/images/posters/${slug}-${checksum.slice(0, 20)}.webp`;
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
	return `${storage.publicUrl.replace(/\/$/, '')}${path}`;
}
