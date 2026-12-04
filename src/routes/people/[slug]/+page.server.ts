import { toCatalogSummary } from '$lib/tv/catalog-summary';
import { fetchAllContent, getContentServiceStatus } from '$lib/server/content-service';
import { publicCacheHeaders } from '$lib/server/public-cache';
import type { Actions, PageServerLoad } from './$types';
import { createSupabaseServiceClient } from '$lib/server/supabaseClient';
import { trySendTelegramMessage } from '$lib/server/telegram';
import {
	getPersonInstagramHandles,
	memberProfileKey,
	personCredits,
	removePersonClaim
} from '$lib/server/person-profiles';
import { localizeHref } from '$lib/paraglide/runtime';
import { slugify } from '$lib/tv/slug';
import { error, fail, redirect } from '@sveltejs/kit';

function safeDecodeURIComponent(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

export const load: PageServerLoad = async ({ params, parent, locals, setHeaders }) => {
	const rawParam = safeDecodeURIComponent(params.slug);
	const slug = slugify(rawParam);
	if (!slug) throw error(404, 'Person not found');
	if (rawParam !== slug) throw redirect(301, localizeHref(`/people/${slug}`));

	const parentData = await parent();

	let linkedMemberId: string | null = null;
	let ownClaimStatus: 'pending' | 'approved' | 'rejected' | null = null;
	let claimsAvailable = false;
	let canClaim = false;
	try {
		const supabase = createSupabaseServiceClient();
		const [approved, own] = await Promise.all([
			supabase
				.from('profile_claims')
				.select('user_id')
				.eq('person_slug', slug)
				.eq('status', 'approved')
				.maybeSingle(),
			parentData.user
				? supabase
						.from('profile_claims')
						.select('person_slug, status')
						.eq('user_id', parentData.user.id)
						.or(`person_slug.eq.${slug},status.eq.approved`)
				: null
		]);
		linkedMemberId = approved.data?.user_id ?? null;
		if (approved.error || own?.error)
			throw new Error(approved.error?.message ?? own?.error?.message);
		ownClaimStatus =
			own?.data?.find((claim) => claim.person_slug === slug && claim.status !== 'approved')
				?.status ?? null;
		canClaim = !linkedMemberId && !own?.data?.some((claim) => claim.status === 'approved');
		claimsAvailable = true;
	} catch (claimError) {
		console.warn('[people] Claims unavailable:', claimError);
	}

	if (linkedMemberId) {
		setHeaders(publicCacheHeaders(true));
		redirect(307, localizeHref(`/profile/${memberProfileKey(linkedMemberId, slug)}`));
	}

	const [content, instagramHandles] = await Promise.all([
		fetchAllContent(),
		getPersonInstagramHandles(locals.supabase, slug)
	]);
	const { filtered, name, roles } = personCredits(slug, content);
	if (!filtered.length) error(404, 'Person not found');

	setHeaders(
		publicCacheHeaders(
			Boolean(parentData.session || parentData.user),
			!claimsAvailable || Boolean(getContentServiceStatus().lastError)
		)
	);

	return {
		content: filtered.map(toCatalogSummary),
		name,
		slug,
		roles,
		instagramHandles,
		ownClaimStatus,
		canClaim,
		claimsAvailable
	};
};

export const actions: Actions = {
	claim: async ({ locals, params, request, url }) => {
		const { user } = await locals.safeGetSession();
		if (!user) return fail(401, { message: 'Sign in to claim your credits.' });
		const slug = slugify(params.slug);
		if (!slug || slug !== params.slug) return fail(404, { message: 'Person not found.' });
		const form = await request.formData();
		const command = form.get('command');
		const supabase = createSupabaseServiceClient();

		if (command === 'withdraw' || command === 'unlink' || command === 'dismiss') {
			const status =
				command === 'withdraw' ? 'pending' : command === 'unlink' ? 'approved' : 'rejected';
			const result = await removePersonClaim(supabase, user.id, slug, status);
			if (result.error) {
				console.error('[people] Claim removal failed:', result.error.message);
				return fail(500, { message: 'We couldn’t remove the claim. Please try again.' });
			}
			if (!result.data)
				return fail(409, {
					message: 'Your claim has changed. Refresh the page to see its current status.'
				});
			return { message: command === 'unlink' ? 'Member profile unlinked.' : 'Claim removed.' };
		}

		const evidence = form.get('evidence');
		if (
			command !== 'submit' ||
			typeof evidence !== 'string' ||
			evidence.trim().length < 10 ||
			evidence.trim().length > 1000
		) {
			return fail(400, { message: 'Enter 10–1000 characters that help verify your identity.' });
		}
		const approved = await supabase
			.from('profile_claims')
			.select('person_slug, user_id')
			.eq('status', 'approved')
			.or(`person_slug.eq.${slug},user_id.eq.${user.id}`);
		if (approved.error) {
			console.error('[people] Claim lookup failed:', approved.error.message);
			return fail(503, { message: 'Claims are temporarily unavailable.' });
		}
		if (approved.data.some((claim) => claim.user_id === user.id))
			return fail(409, {
				message:
					'Your member profile already has verified credits. Unlink them before claiming another page.'
			});
		if (approved.data.length)
			return fail(409, { message: 'These credits are already linked to a member.' });
		const { name, filtered } = personCredits(slug, await fetchAllContent());
		if (!filtered.length) return fail(404, { message: 'Person not found.' });
		const result = await supabase.from('profile_claims').insert({
			person_slug: slug,
			person_name: name,
			user_id: user.id,
			evidence: evidence.trim()
		});
		if (result.error?.code === '23505')
			return fail(409, { message: 'You already have a claim for these credits.' });
		if (result.error) {
			console.error('[people] Claim submission failed:', result.error.message);
			return fail(500, { message: 'We couldn’t submit the claim. Please try again.' });
		}
		await trySendTelegramMessage(
			`New Jumpflix profile claim for ${name}\n${url.origin}/admin/profile-claims`,
			{ signal: AbortSignal.timeout(4000) }
		);
		return { message: 'Claim submitted for review.' };
	}
};
