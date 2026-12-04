import { createSupabaseServiceClient } from './supabaseClient';
import { trySendTelegramMessage } from './telegram';
import {
	linkSubmissionTitle,
	lookupSubmissionTitle,
	parseVideoSubmissionSource
} from './video-submission-source';

async function catalogHasSource(
	service: ReturnType<typeof createSupabaseServiceClient>,
	source: NonNullable<ReturnType<typeof parseVideoSubmissionSource>>
) {
	if (source.kind === 'other') return false;
	if (source.kind === 'playlist') {
		const result = await service
			.from('series_seasons')
			.select('id')
			.eq('playlist_id', source.id)
			.limit(1);
		return Boolean(result.data?.length);
	}
	if (source.kind === 'vimeo') {
		const result = await service
			.from('media_items')
			.select('id')
			.eq('vimeo_id', source.id)
			.limit(1);
		return Boolean(result.data?.length);
	}
	const [films, episodes] = await Promise.all([
		service.from('media_items').select('id').eq('video_id', source.id).limit(1),
		service.from('series_episodes').select('id').eq('video_id', source.id).limit(1)
	]);
	return Boolean(films.data?.length || episodes.data?.length);
}

export async function saveVideoSubmission(
	title: string | null,
	source: string | null,
	origin: string
) {
	const service = createSupabaseServiceClient();
	const parsed = source ? parseVideoSubmissionSource(source) : null;
	if (parsed && (await catalogHasSource(service, parsed))) {
		return { data: null, error: { code: 'already_in_catalog' } };
	}
	const displayTitle =
		parsed && title === linkSubmissionTitle
			? ((await lookupSubmissionTitle(parsed)) ?? title)
			: title;
	const result = await service
		.from('video_submissions')
		.insert({ title: displayTitle, source, source_key: parsed?.key ?? null })
		.select('id')
		.single();
	if (result.error) {
		if (result.error.code !== '23505') {
			console.error('[video submissions] Insert failed:', result.error.code);
		}
		return result;
	}
	await trySendTelegramMessage(
		`New Jumpflix video submission\n${origin}/submissions#submission-${result.data.id}`,
		{ signal: AbortSignal.timeout(4000) }
	);
	return result;
}
