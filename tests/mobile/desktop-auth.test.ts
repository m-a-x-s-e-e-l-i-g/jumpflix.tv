import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desktopReturnUrl } from '../../src/lib/server/desktop-auth';
import { GET, HEAD } from '../../src/routes/auth/desktop/+server';

const nonce = 'f'.repeat(32);
const target = `http://127.0.0.1:51312/jumpflix/${nonce}`;
function event(query = '') {
	const url = new URL('https://www.jumpflix.tv/auth/desktop' + query);
	return { url } as Parameters<typeof GET>[0];
}

test('desktop availability probe accepts HEAD without a login', async () => {
	const response = await HEAD(event());
	assert.equal(response.status, 204);
	assert.equal(response.headers.get('X-Jumpflix-Desktop'), 'pkce-v1');
	assert.equal(response.body, null);
});

test('browser visits explain how to sign in and invalid callbacks stay on the site', async () => {
	const direct = await GET(event());
	assert.equal(direct.status, 200);
	assert.equal(direct.headers.get('X-Jumpflix-Desktop'), 'pkce-v1');
	const invalid = await GET(event('?code=abc&port=51312'));
	assert.equal(invalid.status, 400);
	assert.equal(invalid.headers.get('location'), null);
});

test('redirects only the code or cancellation to the app without caching or a referrer', async () => {
	for (const [params, expected] of [
		['code=abc-123&next=https://example.com&access_token=ignored', 'code=abc-123'],
		['error=denied&error_description=ignored', 'error=cancelled']
	]) {
		const response = await GET(event(`?port=51312&nonce=${nonce}&${params}`));
		assert.equal(response.status, 303);
		assert.equal(response.headers.get('location'), `${target}?${expected}#`);
		assert.equal(response.headers.get('cache-control'), 'no-store');
		assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
	}
});

function redirect(values: Record<string, string>) {
	return desktopReturnUrl(
		new URLSearchParams({ port: '51312', nonce, code: 'abc-123', ...values })
	);
}

test('forwards a desktop code to loopback only', () => {
	assert.equal(
		redirect({ next: 'https://example.com', access_token: 'secret' }),
		target + '?code=abc-123'
	);
	assert.equal(redirect({ error: 'denied' }), target + '?error=cancelled');
});

test('rejects malformed or missing desktop parameters', () => {
	for (const port of ['80', '65536', '51312@evil.test', '01234'])
		assert.equal(redirect({ port }), null);
	assert.equal(redirect({ nonce: '../' }), null);
	assert.equal(redirect({ code: '' }), null);
	assert.equal(redirect({ code: 'abc&extra=true' }), null);
});

test('rejects ambiguous callback parameters', () => {
	for (const name of ['port', 'nonce', 'code', 'error']) {
		const params = new URLSearchParams({ port: '51312', nonce, code: 'abc-123', error: 'denied' });
		params.append(name, 'duplicate');
		assert.equal(desktopReturnUrl(params), null);
	}
});

test('matches Rust and Compose desktop callback formats', () => {
	for (const port of ['10000', '65535']) {
		const code = 'a0cb80d9-ea0c-40ee-b436-7cadf67c2b26';
		assert.equal(
			redirect({ port, code }),
			`http://127.0.0.1:${port}/jumpflix/${nonce}?code=${code}`
		);
	}
});
