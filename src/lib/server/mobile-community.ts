import { z } from 'zod';
import { memberDetails } from './member-details';

const list = z.uuid();
const title = z.string().trim().min(1).max(80);
const visibility = z.boolean();
const media = z.int().positive();
export const change = z.discriminatedUnion('action', [
	z.strictObject({ action: z.literal('create'), title, visible: visibility.default(false) }),
	z.strictObject({ action: z.literal('edit'), list, title, visible: visibility }),
	z.strictObject({ action: z.literal('delete'), list }),
	z.strictObject({ action: z.literal('add'), list, media }),
	z.strictObject({ action: z.literal('remove'), list, media }),
	z.strictObject({
		action: z.literal('profile'),
		bio: z.string().trim().max(400),
		instagram: z
			.string()
			.trim()
			.max(31)
			.transform((v) => v.replace(/^@/, '')),
		youtube: z.string().trim().max(250)
	})
]);

export function profileFields(input: Extract<z.infer<typeof change>, { action: 'profile' }>) {
	const { bio, instagram, youtube } = memberDetails({
		public_bio: input.bio,
		public_instagram: input.instagram,
		public_youtube: input.youtube
	});
	if ((input.instagram && !instagram) || (input.youtube && !youtube)) return null;
	return { public_bio: bio, public_instagram: instagram, public_youtube: youtube };
}

type ListRow = { id: string; title: string; is_public: boolean; items: { media_id: number }[] };
export function visibleLists(rows: ListRow[], owner: boolean) {
	return rows
		.filter((r) => owner || r.is_public)
		.map((r) => ({
			id: r.id,
			title: r.title,
			visible: r.is_public,
			items: r.items.map((item) => item.media_id)
		}));
}
