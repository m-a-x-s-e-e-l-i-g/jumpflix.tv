import { error, fail } from '@sveltejs/kit';
import { z } from 'zod';
import { requireAdmin } from '$lib/server/admin';
import { createSupabaseServiceClient } from '$lib/server/supabaseClient';
import type { Actions, PageServerLoad } from './$types';

const pageSize = 30;

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	const { user } = await locals.safeGetSession();
	requireAdmin(user);
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' });

	const status = url.searchParams.get('status') === 'approved' ? 'approved' : 'pending';
	const parsedPage = z.coerce
		.number()
		.int()
		.min(1)
		.max(100_000)
		.safeParse(url.searchParams.get('page'));
	const page = parsedPage.success ? parsedPage.data : 1;
	const offset = (page - 1) * pageSize;
	const { data, error: queryError } = await createSupabaseServiceClient()
		.from('profile_claims')
		.select('id, person_slug, person_name, user_id, evidence')
		.eq('status', status)
		.order('created_at')
		.order('id')
		.range(offset, offset + pageSize);
	if (queryError) {
		console.error('[profile claims] Queue load failed:', queryError.message);
		error(503, 'Claims are temporarily unavailable.');
	}
	return { claims: data.slice(0, pageSize), status, page, hasMore: data.length > pageSize };
};

export const actions: Actions = {
	review: async ({ locals, request }) => {
		const { user } = await locals.safeGetSession();
		requireAdmin(user);
		const form = await request.formData();
		const id = z.uuid().safeParse(form.get('id'));
		const decision = z.enum(['approve', 'reject', 'revoke']).safeParse(form.get('decision'));
		if (!id.success || !decision.success)
			return fail(400, { message: 'Choose a claim and a decision.' });
		const { data, error: updateError } = await createSupabaseServiceClient()
			.from('profile_claims')
			.update({ status: decision.data === 'approve' ? 'approved' : 'rejected' })
			.eq('id', id.data)
			.eq('status', decision.data === 'revoke' ? 'approved' : 'pending')
			.select('id')
			.maybeSingle();
		if (updateError?.code === '23505') {
			return fail(409, {
				message: updateError.message.includes('profile_claims_approved_user_idx')
					? 'This member already has verified credits. Revoke the current link before approving another.'
					: 'These credits already have a verified member. Revoke that link before approving a replacement.'
			});
		}
		if (updateError) {
			console.error('[profile claims] Review failed:', updateError.message);
			return fail(500, { message: 'We couldn’t save that decision. Please try again.' });
		}
		if (!data)
			return fail(409, {
				message: 'This claim has already changed. Refresh the queue before trying again.'
			});
		return {
			message:
				decision.data === 'approve'
					? 'Claim approved.'
					: decision.data === 'revoke'
						? 'Verified link revoked.'
						: 'Claim declined.'
		};
	}
};
