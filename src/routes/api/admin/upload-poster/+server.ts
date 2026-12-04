import { error, json } from '@sveltejs/kit';
import { requireAdmin } from '$lib/server/admin';
import { posterSlug } from '$lib/server/poster-jobs';
import { MAX_POSTER_BYTES, posterStorage, uploadPoster } from '$lib/server/poster-storage';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals, setHeaders }) => {
	requireAdmin((await locals.safeGetSession()).user);
	setHeaders({ 'cache-control': 'private, no-store' });
	const storage = posterStorage();
	if (!storage) error(503, 'Poster uploads are unavailable.');
	const form = await request.formData().catch(() => null);
	const slug = posterSlug.safeParse(form?.get('slug'));
	const file = form?.get('poster');
	if (!slug.success) error(400, 'Set a poster filename or slug before uploading.');
	if (
		!(file instanceof File) ||
		!file.size ||
		!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
	) {
		error(400, 'Choose a JPEG, PNG or WebP image.');
	}
	if (file.size > MAX_POSTER_BYTES) error(413, 'Choose a poster under 4 MB.');
	try {
		return json({
			posterUrl: await uploadPoster(storage, Buffer.from(await file.arrayBuffer()), slug.data)
		});
	} catch (err) {
		console.error('Poster upload failed', err instanceof Error ? err.message : 'Unknown error');
		error(502, 'Could not process and upload the poster. Check the image and try again.');
	}
};
