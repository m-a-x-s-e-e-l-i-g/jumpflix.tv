import { communityStats } from '$lib/server/community-stats';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, setHeaders }) => {
	await parent();
	setHeaders({
		'Cache-Control': 'private, no-store',
		'CDN-Cache-Control': 'no-store',
		'Netlify-CDN-Cache-Control': 'no-store',
		Vary: 'Cookie'
	});

	return communityStats();
};
