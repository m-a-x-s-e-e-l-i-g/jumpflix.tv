import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';
import type { KnownPerson } from '../../src/lib/server/person-profiles';

let server: ViteDevServer;
type LoadResult = {
	people: {
		all: (KnownPerson & { mentions: number; variants: string[] })[];
		potentialMatches: unknown[];
		lookAlikeMatches: { left: KnownPerson; right: KnownPerson }[];
	};
};
let load: (request: ReturnType<typeof event>) => Promise<LoadResult>;
const originalFetch = globalThis.fetch;
const admin = { id: 'people-loader-test', email: 'people-loader-test@example.com' };
const member = { id: '73ce2eef-1e4e-45c4-80af-d200f803a2b3', email: 'member@example.test' };
const creditedName = 'Avery Example';
const origin = 'https://jumpflix.test';
let queue: typeof import('../../src/routes/admin/profile-claims/+page.server');
let people: typeof import('../../src/routes/people/[slug]/+page.server');
let submissions: typeof import('../../src/routes/submissions/+page.server');
const testEnv = {
	ADMIN_EMAILS: admin.email,
	ADMIN_USER_IDS: admin.id,
	PUBLIC_SUPABASE_URL: 'https://people-loader-test.invalid',
	PUBLIC_SUPABASE_ANON_KEY: 'test-key',
	SUPABASE_SERVICE_ROLE_KEY: 'test-key',
	TELEGRAM_BOT_TOKEN: 'test-bot-token',
	TELEGRAM_CHANNEL_ID: 'test-channel'
};
const originalEnv = Object.fromEntries(Object.keys(testEnv).map((key) => [key, process.env[key]]));
const event = (user: typeof admin | null = admin) => ({
	locals: { safeGetSession: async () => ({ user }) }
});
function hasStatus(error: unknown, status: number) {
	return (
		typeof error === 'object' && error !== null && 'status' in error && error.status === status
	);
}

before(async () => {
	Object.assign(process.env, testEnv);
	server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
	({ load } = await server.ssrLoadModule('/src/routes/admin/people/+page.server.ts'));
	const queueModule = await server.ssrLoadModule(
		'/src/routes/admin/profile-claims/+page.server.ts'
	);
	const peopleModule = await server.ssrLoadModule('/src/routes/people/[slug]/+page.server.ts');
	const submissionsModule = await server.ssrLoadModule('/src/routes/submissions/+page.server.ts');
	queue = { load: queueModule.load, actions: queueModule.actions };
	people = { load: peopleModule.load, actions: peopleModule.actions };
	submissions = { load: submissionsModule.load, actions: submissionsModule.actions };
});

after(async () => {
	globalThis.fetch = originalFetch;
	for (const [key, value] of Object.entries(originalEnv)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	await server?.close();
});

test('people loader selects only credits and includes rows beyond the API page limit', async () => {
	const urls: URL[] = [];
	globalThis.fetch = async (input) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		urls.push(url);
		assert.equal(url.pathname, '/rest/v1/media_items');
		assert.equal(url.searchParams.get('select'), 'creators,starring');
		assert.equal(url.searchParams.get('order'), 'id.asc');
		assert.equal(url.searchParams.get('limit'), '1000');
		const offset = Number(url.searchParams.get('offset'));
		assert.equal(offset, (urls.length - 1) * 1000);
		const rows =
			offset === 0
				? Array.from({ length: 1000 }, () => ({ creators: ['José Smith'], starring: null }))
				: [{ creators: ['Jose Smith'], starring: ['Jose Smith Jr', 'Only On Second Page'] }];
		return Response.json(rows);
	};
	const result = await load(event());
	assert.equal(urls.length, 2);
	const jose = result.people.all.find((p) => p.slug === 'jose-smith');
	assert.ok(jose);
	assert.equal(jose.mentions, 1001);
	assert.deepEqual(jose.variants, ['José Smith', 'Jose Smith']);
	assert.equal(result.people.potentialMatches.length, 1);
	assert.ok(result.people.all.some((p) => p.slug === 'only-on-second-page'));
	assert.ok(result.people.lookAlikeMatches.some((p) => p.right.slug === 'jose-smith-jr'));
});

test('people loader rejects unauthorized requests before fetching credits', async () => {
	globalThis.fetch = async () => {
		throw new Error('Unauthorized database request');
	};
	await assert.rejects(load(event(null)), (error: unknown) => hasStatus(error, 403));
	await assert.rejects(load(event({ id: 'other', email: 'other@example.com' })), (error: unknown) =>
		hasStatus(error, 403)
	);
});

test('people loader returns a retriable error when a later credits page fails', async () => {
	let calls = 0;
	globalThis.fetch = async () => {
		calls++;
		return calls === 1
			? Response.json(
					Array.from({ length: 1000 }, () => ({ creators: ['A Person'], starring: [] }))
				)
			: Response.json({ message: 'Database temporarily unavailable' }, { status: 503 });
	};
	await assert.rejects(load(event()), (error: unknown) => hasStatus(error, 503));
	assert.equal(calls, 2);
});

test('only admins receive current account emails with claim rows', async () => {
	const requests: string[] = [];
	const headers: Record<string, string> = {};
	const request = {
		...event(),
		url: new URL('/admin/profile-claims', origin),
		setHeaders: (value: Record<string, string>) => Object.assign(headers, value)
	} as unknown as Parameters<typeof queue.load>[0];
	globalThis.fetch = async (input) => {
		const path = new URL(String(input)).pathname;
		requests.push(path);
		if (path === '/rest/v1/profile_claims') {
			return Response.json([{ id: 'claim-1', user_id: member.id }]);
		}
		assert.equal(path, `/auth/v1/admin/users/${member.id}`);
		return Response.json({ user: member });
	};
	await assert.rejects(async () => queue.load({ ...request, ...event(member) } as typeof request), {
		status: 403
	});
	assert.deepEqual(requests, []);
	const result = await queue.load(request);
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
			...event(member),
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

test('one queue shows open submissions and lets admins start or delete them', async () => {
	const queries: URL[] = [];
	const source = 'https://youtu.be/example';
	const row = { id: member.id, title: 'Video link submitted', created_at: '2026-12-04T08:00:00Z' };
	let status = 'pending';
	globalThis.fetch = async (input, init) => {
		const url = new URL(String(input));
		queries.push(url);
		assert.equal(url.pathname, '/rest/v1/video_submissions');
		assert.equal(url.searchParams.get('status'), 'in.(pending,approved)');
		if (init?.method === 'PATCH') {
			assert.equal(url.searchParams.get('id'), `eq.${row.id}`);
			if (status !== 'pending' && status !== 'approved') return Response.json([]);
			const update = JSON.parse(String(init.body));
			assert.ok(update.status === 'approved' || update.status === 'declined');
			status = update.status;
			return Response.json([{ id: row.id }]);
		}
		return Response.json([
			...(status === 'pending' || status === 'approved' ? [{ ...row, source }] : [])
		]);
	};
	const url = new URL('/submissions?status=approved', origin);
	const loadQueue = async (user: typeof admin | null, queueUrl = url) =>
		submissions.load({
			...event(user),
			url: queueUrl,
			setHeaders: (headers: Record<string, string>) =>
				assert.equal(headers['cache-control'], 'private, no-store')
		} as unknown as Parameters<typeof submissions.load>[0]);
	const publicQueue = await loadQueue(null);
	assert.equal(publicQueue?.canManage, false);
	assert.equal(queries[0].searchParams.get('select'), 'id,title,created_at');
	assert.equal(queries[0].searchParams.get('title'), 'not.is.null');
	assert.equal(queries[0].searchParams.get('order'), 'created_at.desc,id.desc');
	assert.deepEqual(publicQueue?.submissions, [{ ...row, source: null, sourceUrl: null }]);
	const adminQueue = await loadQueue(admin);
	assert.equal(adminQueue?.canManage, true);
	assert.equal(adminQueue?.submissions[0].sourceUrl, source);

	const manage = (user: typeof admin | null, intent: 'add' | 'delete') =>
		submissions.actions.manage({
			...event(user),
			request: new Request(url, {
				method: 'POST',
				body: new URLSearchParams({ id: row.id, intent })
			})
		} as Parameters<typeof submissions.actions.manage>[0]);
	await assert.rejects(async () => manage(null, 'add'), { status: 403 });
	await assert.rejects(async () => manage(member, 'delete'), { status: 403 });
	assert.equal(queries.length, 2);
	await assert.rejects(async () => manage(admin, 'add'), {
		status: 303,
		location: `/admin/add-movie?submission=${row.id}`
	});
	assert.equal(status, 'approved');
	assert.deepEqual((await loadQueue(null))?.submissions, publicQueue?.submissions);
	await assert.rejects(async () => manage(admin, 'add'), {
		status: 303,
		location: `/admin/add-movie?submission=${row.id}`
	});
	assert.deepEqual(await manage(admin, 'delete'), {
		queueMessage: 'Submission deleted from the queue.'
	});
	assert.equal(status, 'declined');
	assert.deepEqual((await loadQueue(admin))?.submissions, []);
	assert.equal(((await manage(admin, 'add')) as { status: number }).status, 409);

	status = 'added';
	assert.deepEqual(
		(await loadQueue(null, new URL('/submissions?status=added', origin)))?.submissions,
		[]
	);
	assert.equal(((await manage(admin, 'delete')) as { status: number }).status, 409);
});

test('video submission is saved before Telegram, and duplicates do not send alerts', async () => {
	const events: string[] = [];
	const writes: Array<{ title: string; source: string | null; source_key: string | null }> = [];
	const alert = `New Jumpflix video submission\n${origin}/submissions#submission-${member.id}`;
	const id = 'L9oeU6FDYUE';
	const queued = new Set<string>();
	let catalogMatch = false;
	globalThis.fetch = async (input, init) => {
		const url = new URL(String(input));
		if (url.hostname === 'api.telegram.org') {
			const { text } = JSON.parse(String(init?.body));
			events.push(text);
			return Response.json({}, { status: 503 });
		}
		if (url.hostname === 'www.youtube.com') {
			assert.equal(url.pathname, '/oembed');
			assert.equal(url.searchParams.get('url'), `https://www.youtube.com/watch?v=${id}`);
			return Response.json({ title: 'A Parkour &amp; Film' });
		}
		if (['/rest/v1/media_items', '/rest/v1/series_episodes'].includes(url.pathname)) {
			assert.equal(url.searchParams.get('video_id'), `eq.${id}`);
			return Response.json(
				catalogMatch && url.pathname.endsWith('/series_episodes') ? [{ id: 5 }] : []
			);
		}
		assert.equal(url.pathname, '/rest/v1/video_submissions');
		const payload = JSON.parse(String(init?.body));
		writes.push(payload);
		events.push('insert');
		if (payload.source_key && queued.has(payload.source_key)) {
			return Response.json({ code: '23505', message: 'Duplicate' }, { status: 409 });
		}
		if (payload.source_key) queued.add(payload.source_key);
		return Response.json({ id: member.id }, { status: 201 });
	};
	const url = new URL('/submissions?/submit', origin);
	const submit = (fields: Record<string, string>) =>
		submissions.actions.submit({
			...event(null),
			url,
			request: new Request(url, {
				method: 'POST',
				body: new URLSearchParams(fields)
			})
		} as Parameters<typeof submissions.actions.submit>[0]);
	assert.equal(
		((await submit({ submission: 'ftp://example.com/film' })) as { status: number }).status,
		400
	);
	assert.deepEqual(events, []);
	await assert.rejects(async () => submit({ submission: 'A new film' }), { status: 303 });
	await assert.rejects(async () => submit({ submission: `https://youtu.be/${id}?si=tracking` }), {
		status: 303
	});
	await assert.rejects(async () => submit({ submission: 'https://example.test/clip' }), {
		status: 303
	});
	await assert.rejects(
		async () => submit({ title: 'Cached form', source: 'https://youtu.be/cached' }),
		{ status: 303 }
	);
	assert.deepEqual(writes, [
		{ title: 'A new film', source: null, source_key: null },
		{
			title: 'A Parkour & Film',
			source: `https://youtu.be/${id}?si=tracking`,
			source_key: `youtube:${id}`
		},
		{
			title: 'Video link submitted',
			source: 'https://example.test/clip',
			source_key: 'https://example.test/clip'
		},
		{
			title: 'Cached form',
			source: 'https://youtu.be/cached',
			source_key: 'https://youtu.be/cached'
		}
	]);
	assert.deepEqual(events, ['insert', alert, 'insert', alert, 'insert', alert, 'insert', alert]);
	assert.equal(
		((await submit({ submission: `youtube.com/watch?v=${id}&t=30s` })) as { status: number })
			.status,
		409
	);
	assert.equal(writes.at(-1)?.source_key, `youtube:${id}`);
	assert.equal(events.length, 9);
	catalogMatch = true;
	const existing = (await submit({ submission: `https://www.youtube.com/shorts/${id}` })) as {
		status: number;
		data: { submitError: string };
	};
	assert.equal(existing.status, 409);
	assert.deepEqual(existing.data.submitError, 'This video is already in the Jumpflix catalog.');
	assert.equal(events.length, 9);
});
