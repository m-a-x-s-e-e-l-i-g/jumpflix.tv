export type PosterResult = { posterUrl: string; sourceWidth?: number; sourceHeight?: number };
type PosterResponse = {
	id?: string;
	state?: 'queued' | 'running' | 'ready' | 'failed';
	result?: PosterResult;
	message?: string;
};

export async function requestPoster(input: Record<string, unknown>, signal?: AbortSignal) {
	const endpoint = '/api/admin/generate-poster';
	const response = await fetch(endpoint, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(input),
		signal
	});
	let job = (await response.json().catch(() => ({}))) as PosterResponse;
	if (!response.ok) throw new Error(job.message || 'Could not start poster generation.');
	const id = job.id;
	const deadline = Date.now() + 250_000;
	while (id && (job.state === 'queued' || job.state === 'running') && Date.now() < deadline) {
		await new Promise((resolve) => setTimeout(resolve, 3000));
		const status = await fetch(`${endpoint}?job=${encodeURIComponent(id)}`, { signal });
		job = await status.json().catch(() => ({}));
		if (!status.ok) throw new Error(job.message || 'Could not check the poster.');
	}
	if (job.state !== 'ready' || !job.result?.posterUrl) {
		throw new Error(job.message || 'The poster is taking longer than expected. Check back later.');
	}
	return job.result;
}
