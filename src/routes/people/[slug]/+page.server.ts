import { toCatalogSummary } from '$lib/tv/catalog-summary';
import { getContentServiceStatus } from '$lib/server/content-service';
import { publicCacheHeaders } from '$lib/server/public-cache';
import type { Actions, PageServerLoad } from './$types';
import { createSupabaseClient, createSupabaseServiceClient } from '$lib/server/supabaseClient';
import { fetchAllContent } from '$lib/server/content-service';
import {
	isMissingPersonProfilesTableError,
	normalizeInstagramHandles
} from '$lib/server/person-profiles';
import type { ContentItem } from '$lib/tv/types';
import { slugify } from '$lib/tv/slug';
import { error, fail, redirect } from '@sveltejs/kit';

function safeDecodeURIComponent(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

type PersonRoles = {
	creator: boolean;
	athlete: boolean;
};

function personCredits(slug: string, content: ContentItem[]) {
	const displayNameCounts = new Map<string, number>();
	const includedKeys = new Set<string>();
	const filtered: ContentItem[] = [];
	let hasCreator = false;
	let hasAthlete = false;

	for (const item of content) {
		const key = `${(item as any)?.type ?? 'unknown'}:${String((item as any)?.id ?? '')}`;
		if (!key || includedKeys.has(key)) continue;

		const creators = (item as any)?.creators;
		const starring = (item as any)?.starring;

		const creatorNames = Array.isArray(creators) ? (creators as unknown[]) : [];
		const athleteNames = Array.isArray(starring) ? (starring as unknown[]) : [];

		let matches = false;
		let matchesCreator = false;
		let matchesAthlete = false;

		for (const c of creatorNames) {
			if (typeof c !== 'string') continue;
			if (slugify(c) !== slug) continue;
			matches = true;
			matchesCreator = true;
			displayNameCounts.set(c, (displayNameCounts.get(c) ?? 0) + 1);
		}

		for (const s of athleteNames) {
			if (typeof s !== 'string') continue;
			if (slugify(s) !== slug) continue;
			matches = true;
			matchesAthlete = true;
			displayNameCounts.set(s, (displayNameCounts.get(s) ?? 0) + 1);
		}

		if (!matches) continue;

		includedKeys.add(key);
		filtered.push(item);
		if (matchesCreator) hasCreator = true;
		if (matchesAthlete) hasAthlete = true;
	}

	if (filtered.length === 0) throw error(404, 'Person not found');

	let name = slug;
	let bestCount = -1;
	for (const [candidate, count] of displayNameCounts.entries()) {
		if (count > bestCount) {
			bestCount = count;
			name = candidate;
		}
	}

	const roles: PersonRoles = {
		creator: hasCreator,
		athlete: hasAthlete
	};
	return { filtered, name, roles };
}

export const load: PageServerLoad = async ({ params, parent, setHeaders }) => {
	const rawParam = safeDecodeURIComponent(params.slug);
	const slug = slugify(rawParam);
	if (!slug) throw error(404, 'Person not found');
	if (rawParam !== slug) throw redirect(301, `/people/${slug}`);

	const [parentData, content] = await Promise.all([parent(), fetchAllContent()]);
	const { filtered, name, roles } = personCredits(slug, content);
	let instagramHandles: string[] = [];
	try {
		const supabase = createSupabaseClient();
		const { data: profile, error: profileError } = await supabase
			.from('person_profiles')
			.select('instagram_handles')
			.eq('slug', slug)
			.maybeSingle();

		if (profileError) {
			if (!isMissingPersonProfilesTableError(profileError)) {
				console.warn('[people] Failed to load person profile:', profileError.message);
			}
		} else {
			instagramHandles = normalizeInstagramHandles(profile?.instagram_handles ?? []);
		}
	} catch (profileError) {
		console.warn('[people] Failed to initialize person profiles query:', profileError);
	}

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
		if (approved.error || own?.error)
			throw new Error(approved.error?.message ?? own?.error?.message);
		linkedMemberId = approved.data?.user_id ?? null;
		ownClaimStatus = own?.data?.find((claim) => claim.person_slug === slug)?.status ?? null;
		canClaim = !linkedMemberId && !own?.data?.some((claim) => claim.status === 'approved');
		claimsAvailable = true;
	} catch (claimError) {
		console.warn('[people] Claims unavailable:', claimError);
	}

	setHeaders(
		publicCacheHeaders(
			Boolean(parentData.session || parentData.user || linkedMemberId),
			!claimsAvailable || Boolean(getContentServiceStatus().lastError)
		)
	);

	return {
		content: filtered.map(toCatalogSummary),
		name,
		slug,
		roles,
		instagramHandles,
		linkedMemberId,
		ownClaimStatus,
		canClaim,
		claimsAvailable
	};
};

export const actions: Actions = {
	claim: async ({ locals, params, request }) => {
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
			const result = await supabase
				.from('profile_claims')
				.delete()
				.eq('person_slug', slug)
				.eq('user_id', user.id)
				.eq('status', status)
				.select('id')
				.maybeSingle();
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
		const { name } = personCredits(slug, await fetchAllContent());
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
		return { message: 'Claim submitted for review.' };
	}
};
