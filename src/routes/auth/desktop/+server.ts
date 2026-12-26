import type { RequestHandler } from './$types';
import { desktopReturnUrl } from '$lib/server/desktop-auth';

const headers = {
	'Cache-Control': 'no-store',
	'Referrer-Policy': 'no-referrer',
	'X-Robots-Tag': 'noindex'
};

// Both desktop clients check this header before offering Google sign-in.
export const HEAD: RequestHandler = () =>
	new Response(null, {
		status: 204,
		headers: { ...headers, 'X-Jumpflix-Desktop': 'pkce-v1' }
	});

export const GET: RequestHandler = ({ url }) => {
	if (!url.search) {
		return new Response('Start Google sign-in from Account in the JUMPFLIX desktop app.', {
			headers
		});
	}
	const location = desktopReturnUrl(url.searchParams);
	if (!location) return new Response('Invalid desktop sign-in request.', { status: 400, headers });
	// An explicit empty fragment prevents the browser from inheriting one from the provider.
	return new Response(null, { status: 303, headers: { ...headers, location: location + '#' } });
};
