import { error, fail } from '@sveltejs/kit';
import { z } from 'zod';
import { requireAdmin } from '$lib/server/admin';
import { fetchPeopleCredits } from '$lib/server/content-service';
import { indexMemberMatches } from '$lib/server/member-matching';
import { buildKnownPeopleMap } from '$lib/server/person-profiles';
import { createSupabaseServiceClient } from '$lib/server/supabaseClient';
import type { Actions, PageServerLoad } from './$types';

const pageSize = 30;
const batchSize = 500;

async function collectRows<T>(
	read: (offset: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
) {
	const rows: T[] = [];
	for (let offset = 0; ; offset += batchSize) {
		const { data, error } = await read(offset);
		if (error || !data) throw new Error(error?.message ?? 'Missing results');
		rows.push(...data);
		if (data.length < batchSize) return rows;
	}
}

async function loadMatches(supabase: ReturnType<typeof createSupabaseServiceClient>) {
	const [content, handles, claims, reviewed, members] = await Promise.all([
		fetchPeopleCredits(),
		collectRows((offset) =>
			supabase
				.from('person_profiles')
				.select('slug, instagram_handles')
				.order('slug')
				.range(offset, offset + batchSize - 1)
		),
		collectRows((offset) =>
			supabase
				.from('profile_claims')
				.select('user_id, person_slug, status')
				.order('id')
				.range(offset, offset + batchSize - 1)
		),
		collectRows((offset) =>
			supabase
				.from('profile_match_reviews')
				.select('user_id, person_slug')
				.order('user_id')
				.order('person_slug')
				.range(offset, offset + batchSize - 1)
		),
		collectRows(async (offset) => {
			const { data, error } = await supabase.auth.admin.listUsers({
				page: offset / batchSize + 1,
				perPage: batchSize
			});
			return { data: data?.users, error };
		})
	]);
	const matchMember = indexMemberMatches(buildKnownPeopleMap(content), handles);
	const takenMembers = new Set(
		claims.filter(({ status }) => status === 'approved').map(({ user_id }) => user_id)
	);
	const takenPeople = new Set(
		claims.filter(({ status }) => status === 'approved').map(({ person_slug }) => person_slug)
	);
	const handledPairs = new Set(
		[...claims, ...reviewed].map(({ user_id, person_slug }) => `${user_id}:${person_slug}`)
	);
	return members
		.filter(({ id }) => !takenMembers.has(id))
		.flatMap((member) =>
			matchMember(member).map((match) => ({ ...match, email: member.email ?? null }))
		)
		.filter(
			({ userId, person }) =>
				!takenPeople.has(person.slug) && !handledPairs.has(`${userId}:${person.slug}`)
		)
		.sort(
			(a, b) =>
				b.reasons.length - a.reasons.length ||
				a.person.name.localeCompare(b.person.name) ||
				a.userId.localeCompare(b.userId)
		);
}

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	const { user } = await locals.safeGetSession();
	requireAdmin(user);
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' });

	const requestedStatus = url.searchParams.get('status');
	const status =
		requestedStatus === 'approved' || requestedStatus === 'suggested' ? requestedStatus : 'pending';
	const parsedPage = z.coerce
		.number()
		.int()
		.min(1)
		.max(100_000)
		.safeParse(url.searchParams.get('page'));
	const page = parsedPage.success ? parsedPage.data : 1;
	const offset = (page - 1) * pageSize;
	const service = createSupabaseServiceClient();
	if (status === 'suggested') {
		const matches = await loadMatches(service).catch((problem: unknown) => {
			console.error('[profile claims] Could not load suggested matches:', problem);
			error(503, 'Suggested matches are temporarily unavailable.');
		});
		return {
			matches: matches.slice(offset, offset + pageSize),
			totalMatches: matches.length,
			claims: [],
			status,
			page,
			hasMore: matches.length > offset + pageSize
		};
	}
	const { data, error: queryError } = await service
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
	const claims = data.slice(0, pageSize);
	const emails = new Map(
		await Promise.all(
			[...new Set(claims.map(({ user_id }) => user_id))].map(async (userId) => {
				const { data, error } = await service.auth.admin.getUserById(userId);
				if (error) console.warn('[profile claims] Email lookup failed:', error.status);
				return [userId, data.user?.email ?? null] as const;
			})
		)
	);
	return {
		claims: claims.map((claim) => ({ ...claim, email: emails.get(claim.user_id) ?? null })),
		matches: [],
		totalMatches: 0,
		status,
		page,
		hasMore: data.length > pageSize
	};
};

export const actions: Actions = {
	match: async ({ locals, request }) => {
		const { user } = await locals.safeGetSession();
		requireAdmin(user);
		const form = await request.formData();
		const id = z.uuid().safeParse(form.get('user_id'));
		const slug = z
			.string()
			.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
			.safeParse(form.get('person_slug'));
		const decision = z.enum(['approve', 'reject']).safeParse(form.get('decision'));
		if (!id.success || !slug.success || !decision.success)
			return fail(400, { message: 'Choose a suggested match and a decision.' });
		const service = createSupabaseServiceClient();
		const [account, handles, content, claims] = await Promise.all([
			service.auth.admin.getUserById(id.data),
			service.from('person_profiles').select('slug, instagram_handles').eq('slug', slug.data),
			fetchPeopleCredits(),
			service
				.from('profile_claims')
				.select('id')
				.or(
					`and(user_id.eq.${id.data},person_slug.eq.${slug.data}),and(status.eq.approved,or(user_id.eq.${id.data},person_slug.eq.${slug.data}))`
				)
				.limit(1)
		]);
		if (account.error?.status === 404 || claims.data?.length)
			return fail(409, { message: 'This match is no longer available. Refresh the list.' });
		if (account.error || handles.error || claims.error)
			return fail(503, { message: 'Could not verify this match. Please try again.' });
		const person = buildKnownPeopleMap(content).get(slug.data);
		const match =
			person &&
			indexMemberMatches(new Map([[person.slug, person]]), handles.data)(account.data.user)[0];
		if (!match) return fail(409, { message: 'This match has changed. Refresh the list.' });
		const approve = decision.data === 'approve';
		const result = await service.rpc('review_profile_match', {
			target_user: id.data,
			target_slug: match.person.slug,
			target_name: match.person.name,
			match_evidence: `Suggested match. ${match.reasons.join('. ')}.`,
			approve
		});
		if (result.error && result.error.code !== '23505') {
			console.error('[profile claims] Match review failed:', result.error.message);
			return fail(500, { message: 'Could not save your decision. Please try again.' });
		}
		if (!result.data)
			return fail(409, { message: 'This match has already changed. Refresh the list.' });
		return { message: approve ? 'Match approved. Credits linked.' : 'Match declined.' };
	},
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
