import type { User } from '@supabase/supabase-js';
import { slugify } from '$lib/tv/slug';
import { normalizeInstagramHandles, type KnownPerson } from './person-profiles';

type HandleRow = { slug: string; instagram_handles: string[] };

export function indexMemberMatches(people: Map<string, KnownPerson>, handles: HandleRow[]) {
	const byHandle = new Map<string, Set<string>>();
	for (const { slug, instagram_handles } of handles) {
		if (!people.has(slug)) continue;
		for (const handle of normalizeInstagramHandles(instagram_handles)) {
			const slugs = byHandle.get(handle) ?? new Set<string>();
			slugs.add(slug);
			byHandle.set(handle, slugs);
		}
	}

	return (user: Pick<User, 'id' | 'is_anonymous' | 'user_metadata'>) => {
		if (user.is_anonymous) return [];
		const { name, full_name, username, public_instagram } = user.user_metadata;
		const read = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 120) : '');
		const displayName = read(name) || read(full_name) || read(username);
		const matches = new Map<string, Set<string>>();
		function add(slug: string, reason: string) {
			if (!people.has(slug)) return;
			const reasons = matches.get(slug) ?? new Set<string>();
			reasons.add(reason);
			matches.set(slug, reasons);
		}
		for (const value of [name, full_name]) {
			const name = read(value);
			if (name.includes('@')) continue;
			const slug = slugify(name);
			if (slug.includes('-')) add(slug, 'Profile name matches the credited name');
		}
		const handle = read(public_instagram).toLowerCase();
		for (const slug of byHandle.get(handle) ?? []) add(slug, `Instagram matches @${handle}`);
		const accountName = read(username).replace(/^@/, '').toLowerCase();
		if (accountName.length >= 3 && !accountName.includes('@')) {
			add(slugify(accountName), 'Username matches the credited name');
			for (const slug of byHandle.get(accountName) ?? [])
				add(slug, `Username matches @${accountName}`);
		}
		return Array.from(matches, ([slug, reasons]) => ({
			person: people.get(slug)!,
			userId: user.id,
			displayName: displayName || (handle ? `@${handle}` : 'Jumpflix member'),
			reasons: [...reasons]
		}));
	};
}
