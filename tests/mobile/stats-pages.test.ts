import test from 'node:test';
import assert from 'node:assert/strict';
import { statsPages } from '../../src/lib/server/stats-pages';

test('stats include records after the first thousand without counting a boundary twice', async () => {
	const rows = Array.from({ length: 1015 }, (_, i) => i);
	const result = await statsPages(async (from, to) => ({
		data: rows.slice(from, to + 1),
		error: null
	}));
	assert.deepEqual(result.data, rows);
});
test('a failed page cannot silently reduce a member score', async () => {
	const result = await statsPages(async (from) =>
		from ? { data: null, error: { message: 'offline' } } : { data: Array(500).fill(1), error: null }
	);
	assert.equal(result.data, null);
	assert.equal(result.error?.message, 'offline');
});
