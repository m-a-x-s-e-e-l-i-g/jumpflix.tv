import type { User } from '@supabase/supabase-js';

export function memberDisplayName(
	user: Pick<User, 'email' | 'user_metadata'> | null | undefined,
	statsUsername: unknown
) {
	for (const value of [
		user?.user_metadata?.name,
		user?.user_metadata?.username,
		user?.email?.split('@', 1)[0],
		statsUsername
	]) {
		if (typeof value === 'string' && value.trim()) return value.trim();
	}
	return '';
}

// Only these opt-in fields from Auth metadata may appear on a public profile.
export function memberDetails(metadata: Record<string, unknown> = {}) {
	const bio = metadata.public_bio;
	const instagram = metadata.public_instagram;
	const youtube = metadata.public_youtube;
	return {
		bio: typeof bio === 'string' ? bio.trim().slice(0, 400) : '',
		instagram:
			typeof instagram === 'string' &&
			/^[a-z\d._]{1,30}$/i.test(instagram) &&
			!/^\.{1,2}$/.test(instagram)
				? instagram.toLowerCase()
				: '',
		youtube: typeof youtube === 'string' ? youtubeChannel(youtube) : ''
	};
}

function youtubeChannel(value: string) {
	const channel = value
		.trim()
		.replace(/^https?:\/\/(?:www\.|m\.)?youtube\.com\//i, '')
		.split(/[?#]/, 1)[0]
		.replace(/\/$/, '');
	if (
		!/^(?:@[\p{L}\p{M}\p{N}_.·-]{1,100}|(?:channel|c|user)\/[\w.-]{1,100})$/u.test(channel) ||
		/\/\.{1,2}$/.test(channel)
	)
		return '';
	return `https://www.youtube.com/${channel}`;
}
