(() => {
	'use strict';
	const el = (id) => document.getElementById(id);
	const { origin, key } = JSON.parse(decodeURIComponent(document.body.dataset.config));
	const proceed = el('continue');
	const cancel = el('cancel');
	const storageKey = 'jumpflix-tv-sign-in';
	const query = new URLSearchParams(location.search);
	const fragment = location.hash.slice(1);
	const callback = location.origin + '/auth/tv';
	history.replaceState(null, '', '/auth/tv');
	const valid = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(value);
	let timeout;
	function finish(message) {
		clearTimeout(timeout);
		proceed.onclick = cancel.onclick = null;
		proceed.hidden = cancel.hidden = el('warning').hidden = el('label').hidden = true;
		el('message').textContent = message;
		try {
			sessionStorage.removeItem(storageKey);
		} catch {}
	}
	try {
		const match = /^([a-zA-Z0-9_-]{43})\.([a-zA-Z0-9_-]{43})$/.exec(fragment);
		const initial = match && !query.size;
		if (!initial && !query.has('stateId')) return;
		const pair = initial
			? {
					challenge: match[1],
					channel: match[2],
					expires: Date.now() + 300000,
					state: crypto.randomUUID()
				}
			: JSON.parse(sessionStorage.getItem(storageKey));
		if (
			!pair ||
			!valid(pair.challenge) ||
			!valid(pair.channel) ||
			!Number.isFinite(pair.expires) ||
			(!initial && (!pair.state || pair.state !== query.get('stateId')))
		)
			return;
		const expired = () => finish('This code has expired. Scan a new QR code on your TV.');
		if (pair.expires <= Date.now()) return expired();
		timeout = setTimeout(expired, pair.expires - Date.now());
		const code = query.get('code');
		if (
			!initial &&
			(query.has('error') ||
				query.getAll('code').length !== 1 ||
				!/^[a-zA-Z0-9._~-]{1,2048}$/.test(code))
		) {
			return finish('Sign-in cancelled. Scan the code on your TV to try again.');
		}
		el('label').textContent = pair.challenge.slice(0, 6).toUpperCase();
		el('label').hidden = el('warning').hidden = proceed.hidden = cancel.hidden = false;
		cancel.onclick = () => finish('Sign-in cancelled. You can close this tab.');
		if (initial) {
			el('message').textContent = 'Check the code on your Android TV.';
			proceed.onclick = () => {
				if (Date.now() >= pair.expires) return expired();
				try {
					sessionStorage.setItem(storageKey, JSON.stringify(pair));
					const url = new URL('/auth/v1/authorize', origin);
					url.search = new URLSearchParams({
						provider: 'google',
						redirect_to: callback + '?stateId=' + pair.state,
						code_challenge: pair.challenge,
						code_challenge_method: 's256'
					});
					location.assign(url.href);
				} catch {
					finish('Enable browser storage and scan a new code.');
				}
			};
		} else {
			el('message').textContent = 'Allow this TV to use your JUMPFLIX account?';
			proceed.textContent = 'Sign in on this TV';
			proceed.onclick = async () => {
				if (Date.now() >= pair.expires) return expired();
				proceed.disabled = cancel.disabled = true;
				try {
					// Only a short-lived PKCE code travels over the random channel.
					// No password, TV verifier or web session is transferred.
					const r = await fetch(origin + '/realtime/v1/api/broadcast', {
						method: 'POST',
						credentials: 'omit',
						redirect: 'error',
						headers: { apikey: key, 'Content-Type': 'application/json' },
						body: JSON.stringify({
							messages: [{ topic: 'tv-' + pair.channel, event: 'authorize', payload: { code } }]
						})
					});
					if (!r.ok) throw Error();
					finish(
						'Check the account on your TV and confirm with your remote. If the code has expired, scan a new one.'
					);
				} catch {
					el('message').textContent = 'Could not reach JUMPFLIX. Try again.';
					proceed.disabled = cancel.disabled = false;
				}
			};
		}
	} catch {
		finish('Open the QR code in your phone browser and try again.');
	}
})();
