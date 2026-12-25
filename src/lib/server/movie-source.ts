import { detectStreamProvider } from '../movie-source';

export function parseMovieSource(form: FormData) {
	const provider = String(form.get('provider') || '').trim();
	const externalUrl = String(form.get('external_url') || '').trim() || null;
	const externalOnly = form.get('external_only') === 'true';

	if (externalUrl || externalOnly) {
		const url = URL.parse(externalUrl ?? '');
		if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password)
			return null;

		if (externalOnly) {
			return {
				provider: provider || url.hostname.replace(/^www\./, ''),
				external_url: externalUrl,
				stream_url: null,
				video_id: null,
				vimeo_id: null
			};
		}
	}

	const providerInput = provider.toLowerCase();
	let normalizedProvider: string | null = providerInput || null;

	let youtubeVideoId = String(form.get('video_id') || '').trim() || null;
	let vimeoId = String(form.get('vimeo_id') || '').trim() || null;
	const streamUrl = String(form.get('stream_url') || '').trim() || null;

	if (providerInput === 'vimeo') {
		if (!vimeoId && youtubeVideoId) vimeoId = youtubeVideoId;
		youtubeVideoId = null;
	}

	if (providerInput === 'youtube') {
		if (!youtubeVideoId && vimeoId) youtubeVideoId = vimeoId;
		vimeoId = null;
	}

	if (!normalizedProvider) {
		if (vimeoId && !youtubeVideoId) normalizedProvider = 'vimeo';
		if (youtubeVideoId && !vimeoId) normalizedProvider = 'youtube';
		if (streamUrl) normalizedProvider = detectStreamProvider(streamUrl);
	}

	return {
		provider: normalizedProvider,
		external_url: externalUrl,
		stream_url: streamUrl,
		video_id: youtubeVideoId,
		vimeo_id: vimeoId
	};
}
