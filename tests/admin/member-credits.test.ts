import assert from 'node:assert/strict';
import test from 'node:test';
import { personCredits } from '../../src/lib/server/person-profiles';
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
	assert.deepEqual(personCredits('missing', [made, featured]).filtered, []);
});
