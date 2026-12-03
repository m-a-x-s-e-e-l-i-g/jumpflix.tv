import assert from 'node:assert/strict';
import test from 'node:test';
import { memberProfileKey, personCredits } from '../../src/lib/server/person-profiles';
import type { Movie } from '../../src/lib/tv/types';

test('member credits reuse catalog people matching and preserve both roles', () => {
	const made: Movie = {
		id: 1,
		type: 'movie',
		slug: 'made',
		title: 'Made',
		creators: ['Riley Park']
	};
	const featured: Movie = {
		id: 2,
		type: 'movie',
		slug: 'featured',
		title: 'Featured',
		starring: ['Ríley Park']
	};
	const others: Movie = {
		id: 3,
		type: 'movie',
		slug: 'others',
		title: 'Others',
		starring: ['Other Person']
	};
	const result = personCredits('riley-park', [made, featured, others, made]);
	assert.deepEqual(result.filtered, [made, featured]);
	assert.deepEqual(result.roles, { creator: true, athlete: true });
	assert.deepEqual(personCredits('riley-park', [made]).roles, { creator: true, athlete: false });
	assert.deepEqual(personCredits('riley-park', [featured]).roles, {
		creator: false,
		athlete: true
	});
	const missing = personCredits('missing', [made, featured]);
	assert.deepEqual(missing.filtered, []);
	assert.deepEqual(missing.roles, { creator: false, athlete: false });
});

test('claimed member URLs use credit slugs and reserve UUIDs for member IDs', () => {
	const memberId = 'c4155cd4-078d-48ef-a63f-9490d6ee430a';
	assert.equal(memberProfileKey(memberId, 'riley-park'), 'riley-park');
	assert.equal(memberProfileKey(memberId), memberId);
	assert.equal(memberProfileKey(memberId, '4e870421-b942-48af-a93d-ed4b6e970d9c'), memberId);
});
