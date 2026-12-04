import { z } from 'zod';
import { createSupabaseServiceClient } from './supabaseClient';
import { trySendTelegramMessage } from './telegram';

export const linkSubmissionTitle = 'Video link submitted';

export const videoTitle = z
	.string()
	.trim()
	.min(1)
	.max(160)
	.refine((title) => !/https?:\/\/|\S+@\S+\.\S+|[\r\n]/i.test(title));

export function videoSourceUrl(source: string): string | null {
	try {
		const url = new URL(source);
		return (url.protocol === 'https:' || url.protocol === 'http:') &&
			!url.username &&
			!url.password &&
			url.href.length <= 400
			? url.href
			: null;
	} catch {
		return null;
	}
}

export async function saveVideoSubmission(
	title: string | null,
	source: string | null,
	origin: string
) {
	const result = await createSupabaseServiceClient()
		.from('video_submissions')
		.insert({ title, source })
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
