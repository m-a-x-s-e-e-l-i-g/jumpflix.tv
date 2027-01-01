import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { randomUUID } from 'node:crypto';

const script = readFileSync('static/tv-sign-in.js', 'utf8');
const challenge = 'A'.repeat(43);
const channel = 'B'.repeat(43);
const origin = 'https://www.jumpflix.tv';

function phone() {
	const storage = new Map<string, string>();
	const messages: unknown[] = [];
	let destination = '';
	function load(hash = '', search = '') {
		const elements = new Map<
			string,
			{ hidden: boolean; textContent: string; onclick?: () => Promise<void> }
		>();
		function getElementById(id: string) {
			if (!elements.has(id)) elements.set(id, { hidden: true, textContent: '' });
			return elements.get(id)!;
		}
		runInNewContext(script, {
			document: {
				getElementById,
				body: {
					dataset: {
						config: encodeURIComponent(
							JSON.stringify({ origin: 'https://auth.example.test', key: 'public' })
						)
					}
				}
			},
			location: {
				hash,
				search,
				origin,
				assign: (value: string) => {
					destination = value;
				}
			},
			history: { replaceState: () => {} },
			crypto: { randomUUID },
			sessionStorage: {
				setItem: (k: string, v: string) => storage.set(k, v),
				getItem: (k: string) => storage.get(k) ?? null,
				removeItem: (k: string) => storage.delete(k)
			},
			URL,
			URLSearchParams,
			setTimeout: () => 0,
			clearTimeout: () => {},
			fetch: async (_: string, options: RequestInit) => {
				messages.push(JSON.parse(String(options.body)));
				return { ok: true };
			}
		});
		return getElementById;
	}
	function scan() {
		const initial = load('#' + challenge + '.' + channel);
		assert.equal(initial('label').textContent, 'AAAAAA');
		initial('continue').onclick!();
		const url = new URL(destination);
		assert.equal(url.searchParams.get('code_challenge'), challenge);
		assert.equal(url.searchParams.get('code_challenge_method'), 's256');
		assert.equal(url.href.includes(channel), false);
		return new URL(url.searchParams.get('redirect_to')!).search;
	}
	return { load, scan, storage, messages };
}

test('TV login needs approval and sends only one PKCE code to the scanned channel', async () => {
	const p = phone();
	const query = p.scan() + '&code=fixture-code';
	const page = p.load('', query);
	assert.equal(p.messages.length, 0);
	await page('continue').onclick!();
	assert.deepEqual(p.messages, [
		{
			messages: [{ event: 'authorize', topic: 'tv-' + channel, payload: { code: 'fixture-code' } }]
		}
	]);
	assert.equal(p.storage.size, 0);
	assert.equal(p.load('', query)('continue').hidden, true);
});

test('wrong tab, changed state, stale codes, cancellation and duplicate codes do not send', () => {
	for (const kind of ['tab', 'state', 'expired', 'cancel', 'duplicate', 'provider']) {
		const p = phone();
		let query = p.scan() + '&code=fixture';
		if (kind === 'tab') p.storage.clear();
		if (kind === 'state') query = '?stateId=other&code=fixture';
		if (kind === 'expired')
			p.storage.forEach((v, k) =>
				p.storage.set(k, JSON.stringify({ ...JSON.parse(v), expires: 0 }))
			);
		if (kind === 'duplicate') query += '&code=other';
		if (kind === 'provider') query += '&error=access_denied';
		const page = p.load('', query);
		if (kind === 'cancel') page('cancel').onclick!();
		assert.equal(page('continue').hidden, true, kind);
		assert.equal(p.messages.length, 0);
	}
});
