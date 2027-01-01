import test from 'node:test';
import assert from 'node:assert/strict';
import { change, profileFields, visibleLists } from '../../src/lib/server/mobile-community';

const list = 'fab6ff4d-0787-4efa-b4fe-8db8695bd7bb';
test('list edits are scoped, private by default and cannot supply an owner', () => {
	assert.deepEqual(change.parse({ action: 'create', title: '  Films ' }), {
		action: 'create',
		title: 'Films',
		visible: false
	});
	for (const input of [
		{ action: 'edit', list, title: '  ', visible: true },
		{ action: 'delete', list: 'all' },
		{ action: 'add', list, media: -1 },
		{ action: 'add', list, media: 5, user_id: list },
		{ action: 'create', title: 'a'.repeat(81) }
	])
		assert.equal(change.safeParse(input).success, false);
	for (const action of ['add', 'remove'])
		assert.ok(change.safeParse({ action, list, media: 8 }).success);
});
test('public members exclude private lists and unlisted fields', () => {
	const row = {
		id: list,
		title: 'Trips',
		is_public: false,
		items: [{ media_id: 18 }],
		secret: 'hidden'
	};
	assert.deepEqual(visibleLists([row], false), []);
	assert.deepEqual(visibleLists([row], true), [
		{ id: list, title: 'Trips', visible: false, items: [18] }
	]);
	assert.equal(visibleLists([{ ...row, is_public: true }], false).length, 1);
});
test('profile updates allow only public fields and use website social link rules', () => {
	const c = change.parse({
		action: 'profile',
		bio: ' Hi ',
		instagram: '@JumpFlix',
		youtube: '@example'
	});
	if (c.action !== 'profile') assert.fail();
	assert.deepEqual(profileFields(c), {
		public_bio: 'Hi',
		public_instagram: 'jumpflix',
		public_youtube: 'https://www.youtube.com/@example'
	});
	assert.equal(profileFields({ ...c, youtube: 'https://example.org' }), null);
	assert.equal(change.safeParse({ ...c, email: 'other@example.org' }).success, false);
});
