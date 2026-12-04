import { toCatalogSummary } from '$lib/tv/catalog-summary';
import { getContentServiceStatus } from '$lib/server/content-service';
import { publicCacheHeaders } from '$lib/server/public-cache';
import { fail, type Actions } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { saveVideoSubmission } from '$lib/server/video-submissions';
import { fetchAllContent } from '$lib/server/content-service';

export const load: PageServerLoad = async ({ parent, setHeaders }) => {
	const [parentData, content] = await Promise.all([parent(), fetchAllContent()]);
	const isAuthenticated = Boolean((parentData as any)?.session || (parentData as any)?.user);
	setHeaders(publicCacheHeaders(isAuthenticated, Boolean(getContentServiceStatus().lastError)));

	return { content: content.map(toCatalogSummary) };
};

export const actions: Actions = {
	submitFilm: async ({ request, url }) => {
		const formData = await request.formData();
		const rawSubmission = formData.get('submission');
		const submission = typeof rawSubmission === 'string' ? rawSubmission.trim() : '';

		if (!submission || submission.length > 300) {
			return fail(400, { message: 'Enter a title or link (up to 300 characters).' });
		}
		// Older versions of the form did not tell submitters that their text could become public.
		const { error } = await saveVideoSubmission(null, submission, url.origin);
		if (error && error.code !== '23505' && error.code !== 'already_in_catalog') {
			return fail(503, { message: 'Submissions are temporarily unavailable.' });
		}

		return { success: true };
	}
};
