import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

const admin = { id: 'claims-admin', email: 'admin@example.test' };
const member = { id: '73ce2eef-1e4e-45c4-80af-d200f803a2b3', email: 'member@example.test' };
const creditedName = 'Avery Example';
const origin = 'https://jumpflix.test';
const testEnv = {
	ADMIN_EMAILS: admin.email,
	PUBLIC_SUPABASE_URL: 'https://claims-test.invalid',
	PUBLIC_SUPABASE_ANON_KEY: 'test-key',
	SUPABASE_SERVICE_ROLE_KEY: 'test-key',
	TELEGRAM_BOT_TOKEN: 'test-bot-token',
	TELEGRAM_CHANNEL_ID: 'test-channel'
};
const originalEnv = Object.fromEntries(Object.keys(testEnv).map((key) => [key, process.env[key]]));
const originalFetch = globalThis.fetch;
const session = (user: typeof member | null) => ({ safeGetSession: async () => ({ user }) });
let server: ViteDevServer;
let queue: typeof import('../../src/routes/admin/profile-claims/+page.server');
let people: typeof import('../../src/routes/people/[slug]/+page.server');

before(async () => {
	Object.assign(process.env, testEnv);
	server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
	queue = await server.ssrLoadModule('/src/routes/admin/profile-claims/+page.server.ts');
	people = await server.ssrLoadModule('/src/routes/people/[slug]/+page.server.ts');
});

after(async () => {
	globalThis.fetch = originalFetch;
	for (const [key, value] of Object.entries(originalEnv)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	await server?.close();
});

test('only admins receive current account emails with claim rows', async () => {
	const requests: string[] = [];
	const headers: Record<string, string> = {};
	const event = {
		locals: session(admin),
		url: new URL('/admin/profile-claims', origin),
		setHeaders: (value: Record<string, string>) => Object.assign(headers, value)
	} as Parameters<typeof queue.load>[0];
	globalThis.fetch = async (input) => {
		const path = new URL(String(input)).pathname;
		requests.push(path);
		if (path === '/rest/v1/profile_claims') {
			return Response.json([{ id: 'claim-1', user_id: member.id }]);
		}
		assert.equal(path, `/auth/v1/admin/users/${member.id}`);
		return Response.json({ user: member });
	};
	await assert.rejects(queue.load({ ...event, locals: session(member) } as typeof event), {
		status: 403
	});
	assert.deepEqual(requests, []);
	const result = await queue.load(event);
	assert.equal(result?.claims[0]?.email, member.email);
	assert.equal(headers['cache-control'], 'private, no-store');
	assert.equal(requests.length, 2);
});

test('Telegram alerts follow successful inserts, and failed delivery leaves a claim submitted', async () => {
	let insertStatus = 201;
	let telegramStatus = 200;
	const alerts: string[] = [];
	const submit = () =>
		people.actions.claim({
			locals: session(member),
			params: { slug: 'avery-example' },
			url: new URL('/people/avery-example?/claim', origin),
			request: new Request(`${origin}/people/avery-example?/claim`, {
				method: 'POST',
				body: new URLSearchParams({ command: 'submit', evidence: 'Private verification detail.' })
			})
		} as Parameters<typeof people.actions.claim>[0]);
	globalThis.fetch = async (input, init) => {
		const url = new URL(String(input));
		if (url.pathname === '/rest/v1/profile_claims' && init?.method === 'POST') {
			return insertStatus === 201
				? new Response(null, { status: 201 })
				: Response.json({ code: '23505', message: 'Duplicate claim' }, { status: 409 });
		}
		if (url.pathname === '/rest/v1/media_items') {
			return Response.json([{ id: 1, title: 'Example film', starring: [creditedName] }]);
		}
		if (url.pathname.startsWith('/rest/v1/')) return Response.json([]);
		assert.equal(url.hostname, 'api.telegram.org');
		alerts.push(JSON.parse(String(init?.body)).text);
		return Response.json({}, { status: telegramStatus });
	};
	assert.deepEqual(await submit(), { message: 'Claim submitted for review.' });
	assert.deepEqual(alerts, [
		`New Jumpflix profile claim for ${creditedName}\n${origin}/admin/profile-claims`
	]);
	insertStatus = 409;
	assert.equal(((await submit()) as { status: number }).status, 409);
	assert.equal(alerts.length, 1);
	insertStatus = 201;
	telegramStatus = 503;
	assert.deepEqual(await submit(), { message: 'Claim submitted for review.' });
	assert.equal(alerts.length, 2);
});
