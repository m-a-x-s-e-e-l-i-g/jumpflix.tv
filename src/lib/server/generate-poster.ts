import OpenAI, { toFile } from 'openai';
import sharp from 'sharp';
import {
	getYouTubeThumbnailCandidates,
	isLikelyMissingYouTubeThumbnail
} from '../youtube-thumbnails';
import { MAX_POSTER_BYTES, uploadPoster, type posterStorage } from './poster-storage';
import type { PosterRequest } from './poster-jobs';

const posterPrompt =
	"make movie poster sized image, keep existing text, don't add any additional text, no borders or frames around the poster.";

async function loadThumbnail(url: string) {
	const response = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
	if (
		!response.ok ||
		!response.headers.get('content-type')?.startsWith('image/') ||
		!response.body
	) {
		return null;
	}
	const parts: Uint8Array[] = [];
	let size = 0;
	const reader = response.body.getReader();
	try {
		while (true) {
			const chunk = await reader.read();
			if (chunk.done) break;
			size += chunk.value.length;
			if (size > MAX_POSTER_BYTES) return null;
			parts.push(chunk.value);
		}
	} finally {
		await reader.cancel();
	}
	const image = sharp(Buffer.concat(parts), { limitInputPixels: 40_000_000 });
	const info = await image.metadata();
	return { image, width: info.width, height: info.height };
}

export async function generatePoster(
	input: PosterRequest,
	storage: NonNullable<ReturnType<typeof posterStorage>>,
	apiKey: string
) {
	const urls = input.videoId ? getYouTubeThumbnailCandidates(input.videoId) : [input.thumbnailUrl!];
	let source: Awaited<ReturnType<typeof loadThumbnail>> = null;
	for (const url of urls) {
		const candidate = await loadThumbnail(url).catch(() => null);
		if (
			candidate &&
			(!input.videoId || !isLikelyMissingYouTubeThumbnail(candidate.width, candidate.height))
		) {
			source = candidate;
			break;
		}
	}
	if (!source) throw new Error('No usable thumbnail was found. You can upload a poster instead.');

	const title = input.title.replace(/["\\]/g, '\\$&');
	const result = await new OpenAI({ apiKey, timeout: 175_000, maxRetries: 0 }).images.edit({
		image: await toFile(await source.image.jpeg().toBuffer(), 'thumbnail.jpg', {
			type: 'image/jpeg'
		}),
		prompt: input.includeTitle
			? `make movie poster sized image, include the movie title "${title}" as part of the poster design, preserve other important existing visual elements, no borders or frames around the poster, don't add any other text.`
			: posterPrompt,
		model: 'gpt-image-1.5',
		n: 1,
		size: '1024x1536',
		quality: 'auto',
		background: 'auto',
		input_fidelity: 'high',
		output_format: 'webp'
	});
	const image = result.data?.[0]?.b64_json;
	if (!image) throw new Error('The image generator returned an empty poster.');
	return {
		posterUrl: await uploadPoster(storage, Buffer.from(image, 'base64'), input.slug),
		sourceWidth: source.width,
		sourceHeight: source.height
	};
}
