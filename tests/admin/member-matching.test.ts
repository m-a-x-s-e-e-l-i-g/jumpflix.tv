import assert from 'node:assert/strict';
import test from 'node:test';
import { indexMemberMatches } from '../../src/lib/server/member-matching';
import { buildKnownPeopleMap } from '../../src/lib/server/person-profiles';

const people = buildKnownPeopleMap([
	{ creators: ['Renée Jacobs', 'Alex'], starring: ['Renée Jacobs', 'Theo Moss'] }
]);
const match = indexMemberMatches(people, [
	{ slug: 'renee-jacobs', instagram_handles: ['renee.moves'] },
	{ slug: 'theo-moss', instagram_handles: ['moss.films'] },
	{ slug: 'removed-person', instagram_handles: ['old.handle'] }
]);

test('matches normalized names, usernames, and Instagram with reasons', () => {
	const matches = match({
		id: 'one',
		user_metadata: { name: 'Renee Jacobs', username: 'moss.films', public_instagram: 'RENEE.MOVES' }
	});
	assert.deepEqual(
		matches.map(({ person, reasons }) => [person.slug, reasons]),
		[
			[
				'renee-jacobs',
				['Profile name matches the credited name', 'Instagram matches @renee.moves']
			],
			['theo-moss', ['Username matches @moss.films']]
		]
	);
});

test('ignores single-word names, anonymous accounts and handles for removed credits', () => {
	assert.deepEqual(
		match({ id: 'one', user_metadata: { name: 'Alex', public_instagram: 'old.handle' } }),
		[]
	);
	assert.deepEqual(
		match({ id: 'two', is_anonymous: true, user_metadata: { name: 'Renée Jacobs' } }),
		[]
	);
	assert.deepEqual(match({ id: 'three', user_metadata: { name: 'theo@moss' } }), []);
});
