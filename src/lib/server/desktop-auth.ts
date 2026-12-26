// Forward only a one-time PKCE code, never a provider token or a caller-supplied URL.
export function desktopReturnUrl(params: URLSearchParams): string | null {
	for (const key of ['port', 'nonce', 'code', 'error']) {
		if (params.getAll(key).length > 1) return null;
	}
	const port = params.get('port') ?? '';
	const nonce = params.get('nonce') ?? '';
	const code = params.get('code') ?? '';
	if (!/^[1-9]\d{4}$/.test(port) || Number(port) > 65535) return null;
	if (!/^[a-f0-9]{32}$/.test(nonce)) return null;
	const target = new URL(`http://127.0.0.1:${port}/jumpflix/${nonce}`);
	if (params.has('error')) target.searchParams.set('error', 'cancelled');
	else if (/^[A-Za-z0-9._~-]{1,2048}$/.test(code)) target.searchParams.set('code', code);
	else return null;
	return target.href;
}
