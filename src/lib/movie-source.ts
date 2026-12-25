export function detectStreamProvider(url: string): 'hls' | 'bunny' | 'direct' {
	const trimmed = url.trim();
	if (/\.m3u8(?:$|[?#])/i.test(trimmed)) return 'hls';
	if (/(bunnycdn|b-cdn|mediadelivery|bunny)/i.test(trimmed)) return 'bunny';
	return 'direct';
}

// Plain web pages should open off-site. Extensionless streams can be selected manually.
export function externalFilmDefaults(value: string) {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return null;
	}
	if (!['http:', 'https:'].includes(url.protocol)) return null;
	if (
		detectStreamProvider(value) !== 'direct' ||
		/\.(mp4|webm|mov|m4v|ogv|mpd)$/i.test(url.pathname)
	)
		return null;
	const host = url.hostname.replace(/^www\./, '');
	if (host === 'thecommons.boston') {
		return {
			provider: 'The Commons',
			paid: url.searchParams.get('pop') === 'videos' || url.pathname.startsWith('/paid-film/')
		};
	}
	return { provider: host, paid: false };
}
