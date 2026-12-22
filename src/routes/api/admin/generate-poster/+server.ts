import { createHash, randomBytes } from 'node:crypto';
import { error, json } from '@sveltejs/kit';
import { invalidateContentCache } from '$lib/server/content-service';
import { requireAdmin } from '$lib/server/admin';
import {
	posterJobId,
	posterJobs,
	posterJobRequest,
	publicPosterJob,
	signPosterJob,
	type PosterJob
} from '$lib/server/poster-jobs';
import { posterStorage } from '$lib/server/poster-storage';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals, url, setHeaders }) => {
	requireAdmin((await locals.safeGetSession()).user);
	setHeaders({ 'cache-control': 'private, no-store' });
	const storage = posterStorage();
	if (!storage || !process.env.OPENAI_API_KEY?.trim())
		error(503, 'Poster generation is unavailable.');
	const parsed = posterJobRequest.safeParse(await request.json().catch(() => null));
	if (!parsed.success) error(400, 'Enter a valid poster name and video thumbnail.');
	const input = parsed.data;
	const id =
		'submissionId' in input && input.submissionId
			? createHash('sha256')
					.update(JSON.stringify([input.submissionId, input.videoId ?? input.thumbnailUrl]))
					.digest('hex')
			: randomBytes(32).toString('hex');

	const store = posterJobs();
	const queued: PosterJob = { state: 'queued', input, updatedAt: Date.now() };
	const existing = (await store.get(id, { type: 'json' })) as PosterJob | null;
	if (!existing) await store.setJSON(id, queued, { onlyIfNew: true });
	if (existing && existing.state !== 'queued') return json({ id, ...publicPosterJob(existing) });

	const worker = new URL('/.netlify/functions/poster-worker', url.origin);
	const started = await fetch(worker, {
		method: 'POST',
		body: id,
		headers: { 'x-poster-job-signature': signPosterJob(id, storage.accessKey) },
		redirect: 'error',
		signal: AbortSignal.timeout(8_000)
	}).catch(() => null);
	if (started?.status !== 202) error(503, 'Could not start poster generation. Try again.');
	return json({ id, state: 'queued' }, { status: 202 });
};

export const GET: RequestHandler = async ({ locals, url, setHeaders }) => {
	requireAdmin((await locals.safeGetSession()).user);
	setHeaders({ 'cache-control': 'private, no-store' });
	const id = posterJobId.safeParse(url.searchParams.get('job'));
	if (!id.success) error(404, 'Poster job not found.');
	const job = (await posterJobs().get(id.data, { type: 'json' })) as PosterJob | null;
	if (!job) error(404, 'Poster job not found.');
	if (job.state === 'ready' && (job.refreshedMovieId || job.refreshedSeriesId))
		await invalidateContentCache();
	return json(publicPosterJob(job));
};
