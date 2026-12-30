import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';
import type { RequestHandler } from './$types';

// Keep this callback outside the site's normal auth client. Only the TV can
// exchange its PKCE code, and the phone's existing web session stays separate.
export const GET: RequestHandler = () => {
	const origin = new URL(PUBLIC_SUPABASE_URL).origin;
	const config = encodeURIComponent(JSON.stringify({ origin, key: PUBLIC_SUPABASE_ANON_KEY }));
	const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in on your TV · JUMPFLIX</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100svh;display:grid;place-items:center;background:#100f0f;color:#faf8f6;font:17px/1.5 system-ui,sans-serif}
main{width:min(440px,100%);padding:32px 26px;text-align:center}
img{display:block;width:76px;margin:0 auto 34px;border-radius:20px}
h1{font-size:30px;line-height:1.15;letter-spacing:-.03em}
p{color:#d4cbca}
strong{font:700 32px monospace;letter-spacing:.13em}
button{display:block;width:100%;margin-top:16px;padding:15px;border:0;border-radius:12px;background:#c43223;color:white;font:inherit;font-weight:650}
button:disabled{opacity:.55}
#cancel{background:#302d2d}
[hidden]{display:none}
</style>
<script defer src="/tv-sign-in.js"></script>
</head><body data-config="${config}"><main>
<img src="/icons/icon-192.png" alt="JUMPFLIX">
<h1>Sign in on your TV</h1>
<p id="message" role="status">Scan a new QR code from Account in the JUMPFLIX TV app.</p>
<strong hidden id="label"></strong>
<p hidden id="warning">Only continue if this code matches the TV in front of you. Never use a QR code sent by someone else.</p>
<button hidden id="continue">Continue with Google</button>
<button hidden id="cancel">Cancel</button>
</main></body></html>`;
	return new Response(html, {
		headers: {
			'Content-Type': 'text/html; charset=utf-8',
			'Cache-Control': 'private, no-store',
			'X-Jumpflix-TV': 'pkce-v1',
			'Referrer-Policy': 'no-referrer',
			'X-Robots-Tag': 'noindex',
			'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; connect-src ${origin}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`
		}
	});
};
