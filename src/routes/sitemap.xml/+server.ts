import * as env from '$app/env/public';
import {
	fetchAllContent,
	fetchSeriesEpisodeEntries,
	getContentServiceStatus
} from '$lib/server/content-service';
import { buildSitemap } from '$lib/server/sitemap';
import { memberProfileKey } from '$lib/server/person-profiles';
import { createSupabaseServiceClient } from '$lib/server/supabaseClient';

// The catalog changes independently of deployments. Cache this live snapshot briefly.
export const prerender = false;

async function fetchClaimedProfiles() {
	const service = createSupabaseServiceClient();
	const profiles = new Map<string, string>();
	const pageSize = 1000;
	for (let offset = 0; ; offset += pageSize) {
		const { data, error } = await service
			.from('profile_claims')
			.select('person_slug, user_id')
			.eq('status', 'approved')
			.order('person_slug')
			.range(offset, offset + pageSize - 1);
		if (error) throw error;
		for (const { person_slug, user_id } of data)
			profiles.set(person_slug, memberProfileKey(user_id, person_slug));
		if (data.length < pageSize) return profiles;
	}
}

export const GET = async () => {
	try {
		const [content, episodes, claimedProfiles] = await Promise.all([
			fetchAllContent({ maxAgeMs: 5 * 60 * 1000 }),
			fetchSeriesEpisodeEntries(),
			fetchClaimedProfiles()
		]);
		if (getContentServiceStatus().lastError) throw new Error('Catalog unavailable');
		return new Response(
			buildSitemap(
				env.PUBLIC_SITE_URL || 'https://www.jumpflix.tv',
				content,
				episodes,
				claimedProfiles
			),
			{
				headers: {
					'Content-Type': 'application/xml; charset=UTF-8',
					'Cache-Control': 'public, max-age=300, s-maxage=300'
				}
			}
		);
	} catch (error) {
		console.error('[sitemap] Unable to generate sitemap', error);
		return new Response('Sitemap temporarily unavailable', {
			status: 503,
			headers: { 'Cache-Control': 'no-store' }
		});
	}
};
