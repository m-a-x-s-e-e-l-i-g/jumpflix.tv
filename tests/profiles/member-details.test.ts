import assert from 'node:assert/strict';
import test from 'node:test';
import { memberDetails, memberDisplayName } from '../../src/lib/server/member-details';

test('member names use the account name, username, or email prefix before stats defaults', () => {
	const member = { email: 'filmfan@example.test', user_metadata: {} };
	assert.equal(memberDisplayName(member, 'Jumpflix member'), 'filmfan');
	assert.equal(
		memberDisplayName({ ...member, user_metadata: { username: 'watcher' } }, ''),
		'watcher'
	);
	assert.equal(
		memberDisplayName({ ...member, user_metadata: { name: '  Riley ', username: 'watcher' } }, ''),
		'Riley'
	);
	assert.equal(memberDisplayName(null, 'Catalog viewer'), 'Catalog viewer');
	assert.equal(memberDisplayName({ user_metadata: { name: ' ' } }, ''), '');
});

test('only opt-in public details reach the profile', () => {
	assert.deepEqual(memberDetails({ email: 'private@example.test', bio: 'private' }), {
		bio: '',
		instagram: '',
		youtube: ''
	});
	assert.deepEqual(
		memberDetails({
			public_bio: '  My films  ',
			public_instagram: 'Parkour.Team',
			public_youtube: '@équipe'
		}),
		{
			bio: 'My films',
			instagram: 'parkour.team',
			youtube: 'https://www.youtube.com/@équipe'
		}
	);
	assert.equal(
		memberDetails({ public_youtube: 'https://youtube.com/channel/UCabc/?si=shared' }).youtube,
		'https://www.youtube.com/channel/UCabc'
	);
	for (const url of [
		'https://youtube.com.example.org/@team',
		'javascript:alert(1)',
		'https://youtube.com/watch?v=abc',
		'channel/..'
	]) {
		assert.equal(memberDetails({ public_youtube: url }).youtube, '');
	}
});
