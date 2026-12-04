import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { localizeHref } from '$lib/paraglide/runtime';
import { isAdminUser, requireAdmin } from '$lib/server/admin';
import { createSupabaseServiceClient } from '$lib/server/supabaseClient';
import { saveVideoSubmission } from '$lib/server/video-submissions';
import {
	linkSubmissionTitle,
	looksLikeVideoLink,
	videoSourceUrl,
	videoTitle
} from '$lib/server/video-submission-source';
import type { Actions, PageServerLoad } from './$types';

const pageSize = 30;
const queueStatuses = ['pending', 'approved'] as const;

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, follow' });
	const { user } = await locals.safeGetSession();
	const canManage = isAdminUser(user);
	const parsedPage = z.coerce
		.number()
		.int()
		.min(1)
		.max(100_000)
		.safeParse(url.searchParams.get('page'));
	const page = parsedPage.success ? parsedPage.data : 1;
	const offset = (page - 1) * pageSize;
	const table = createSupabaseServiceClient().from('video_submissions');
	const queue = canManage
		? table.select('id, title, created_at, source')
		: table.select('id, title, created_at').not('title', 'is', null);
	const result = await queue
		.in('status', queueStatuses)
		.order('created_at', { ascending: false })
		.order('id', { ascending: false })
		.range(offset, offset + pageSize);
	if (result.error) {
		console.error('[video submissions] Queue load failed:', result.error.code);
		error(503, 'The submission queue is temporarily unavailable.');
	}

	return {
		canManage,
		page,
		hasMore: result.data.length > pageSize,
		submitted: url.searchParams.get('submitted') === '1',
		submissions: result.data.slice(0, pageSize).map((submission) => {
			const source =
				canManage && 'source' in submission && typeof submission.source === 'string'
					? submission.source
					: null;
			return {
				id: submission.id,
				title: submission.title,
				created_at: submission.created_at,
				source,
				sourceUrl: source ? videoSourceUrl(source) : null
			};
		})
	};
};

export const actions: Actions = {
	submit: async ({ request, url }) => {
		const form = await request.formData();
		const input = z
			.string()
			.catch('')
			.parse(form.get('submission') ?? form.get('title'))
			.trim();
		const draft = input.slice(0, 400);
		const linkOnly = form.has('submission') && looksLikeVideoLink(input);
		const sourceInput = linkOnly ? input : z.string().catch('').parse(form.get('source')).trim();
		const source = sourceInput ? videoSourceUrl(sourceInput) : null;
		if (sourceInput && (!source || sourceInput.length > 400))
			return fail(400, { submitError: 'Enter a valid HTTP or HTTPS video link.', draft });
		const title = videoTitle.safeParse(linkOnly ? linkSubmissionTitle : input);
		if (!title.success)
			return fail(400, {
				submitError: 'Enter a video link or a title of up to 160 characters.',
				draft
			});

		const result = await saveVideoSubmission(title.data, source, url.origin);
		if (result.error?.code === 'already_in_catalog')
			return fail(409, { submitError: 'This video is already in the Jumpflix catalog.', draft });
		if (result.error?.code === '23505')
			return fail(409, { submitError: 'This video is already in the submission queue.', draft });
		if (result.error)
			return fail(503, { submitError: 'Could not save your submission. Please try again.', draft });
		redirect(303, `${localizeHref('/submissions')}?submitted=1#submission-${result.data.id}`);
	},
	manage: async ({ locals, request }) => {
		const { user } = await locals.safeGetSession();
		requireAdmin(user);
		const form = await request.formData();
		const id = z.uuid().safeParse(form.get('id'));
		const intent = z.enum(['add', 'delete']).safeParse(form.get('intent'));
		if (!id.success || !intent.success)
			return fail(400, { queueMessage: 'Choose a submission and an action.' });
		const service = createSupabaseServiceClient();
		const result = await service
			.from('video_submissions')
			.update({ status: intent.data === 'add' ? 'approved' : 'declined' })
			.eq('id', id.data)
			.in('status', queueStatuses)
			.select('id')
			.maybeSingle();
		if (result.error) {
			console.error('[video submissions] Queue update failed:', result.error.code);
			return fail(503, {
				queueMessage: 'Could not update this submission. Please try again.'
			});
		}
		if (!result.data)
			return fail(409, { queueMessage: 'This submission is no longer in the queue.' });
		if (intent.data === 'add')
			redirect(303, `${localizeHref('/admin/add-movie')}?submission=${id.data}`);
		return { queueMessage: 'Submission deleted from the queue.' };
	}
};
