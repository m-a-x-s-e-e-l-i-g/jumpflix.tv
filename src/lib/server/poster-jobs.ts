import { createHmac, timingSafeEqual } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { z } from 'zod';
import { MAX_POSTER_PROMPT_LENGTH } from '../poster-prompt';
import { isYouTubeVideoId } from '../youtube-thumbnails';

export const posterSlug = z
	.string()
	.trim()
	.min(1)
	.max(160)
	.regex(/^[a-z0-9][a-z0-9_-]*$/i);
export const posterJobId = z.string().regex(/^[0-9a-f]{64}$/);
export const posterRequest = z
	.object({
		slug: posterSlug,
		title: z.string().trim().max(512).default(''),
		includeTitle: z.boolean().default(false),
		videoId: z.string().trim().refine(isYouTubeVideoId).optional(),
		thumbnailUrl: z
			.url({ protocol: /^https$/ })
			.max(2048)
			.optional(),
		submissionId: z.uuid().optional()
	})
	.refine((input) => (input.videoId || input.thumbnailUrl) && (!input.includeTitle || input.title));

const refreshPrompt = z.string().trim().min(1).max(MAX_POSTER_PROMPT_LENGTH).optional();
export const posterJobRequest = z.union([
	z.strictObject({ refreshMovieId: z.int().positive(), prompt: refreshPrompt }),
	z.strictObject({ refreshSeriesId: z.int().positive(), prompt: refreshPrompt }),
	posterRequest
]);

export type PosterRequest = z.infer<typeof posterRequest>;
export type PosterResult = {
	posterUrl: string;
	sourceWidth?: number;
	sourceHeight?: number;
};
export type PosterJob =
	| { state: 'queued' | 'running'; input: z.infer<typeof posterJobRequest>; updatedAt: number }
	| { state: 'ready'; result: PosterResult; refreshedMovieId?: number; refreshedSeriesId?: number }
	| { state: 'failed'; message: string };

export const posterJobs = () => getStore({ name: 'poster-jobs', consistency: 'strong' });
export const posterJobTimeout = 240_000;

export function signPosterJob(id: string, key: string) {
	return createHmac('sha256', key).update(`jumpflix-poster-job:${id}`).digest('hex');
}

export function isSignedPosterJob(id: string, signature: string, key: string) {
	return (
		/^[0-9a-f]{64}$/.test(signature) &&
		timingSafeEqual(Buffer.from(signPosterJob(id, key), 'hex'), Buffer.from(signature, 'hex'))
	);
}

export function publicPosterJob(job: PosterJob) {
	if (job.state === 'running' && Date.now() - job.updatedAt > posterJobTimeout) {
		return { state: 'failed', message: 'Poster generation timed out. Generate it again to retry.' };
	}
	return job.state === 'ready' || job.state === 'failed' ? job : { state: job.state };
}
