<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { withUtm } from '$lib/utils';
	import JsonLd from '$lib/components/JsonLd.svelte';
	const description =
		'JUMPFLIX is a curated resource for parkour and freerunning cinema, connecting films, documentaries and series with their creators, athletes and viewing links.';

	type AboutFundingSummary = {
		totalCosts: Array<{ amount: number; currency: string }>;
		totalDonations: Array<{ amount: number; currency: string }>;
		totalCostsEur: number;
		totalDonationsEur: number;
		netBalanceEur: number;
		costsCount: number;
		donationsCount: number;
	};

	let { data }: { data: { fundingSummary: AboutFundingSummary } } = $props();
	const fundingSummary = ((data as any)?.fundingSummary ?? {
		totalCosts: [],
		totalDonations: [],
		totalCostsEur: 0,
		totalDonationsEur: 0,
		netBalanceEur: 0,
		costsCount: 0,
		donationsCount: 0
	}) as AboutFundingSummary;

	const aboutSections = [
		{ href: '#story', label: 'Story' },
		{ href: '#vision', label: 'Vision' },
		{ href: '#autoplay', label: 'Autoplay' },
		{ href: '#video-map', label: 'Video map' },
		{ href: '#transparency', label: 'Costs' },
		{ href: '#contribute', label: 'Contribute' },
		{ href: '#about-me', label: 'About me' }
	];

	function formatMoney(amount: number, currency: string): string {
		return new Intl.NumberFormat(undefined, {
			style: 'currency',
			currency,
			minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
			maximumFractionDigits: 2
		}).format(amount);
	}

	function formatBuckets(values: Array<{ amount: number; currency: string }>): string {
		if (!values?.length) return 'Nothing logged yet';
		return values.map((value) => formatMoney(value.amount, value.currency)).join(' / ');
	}

	function formatEuro(amount: number): string {
		return formatMoney(amount, 'EUR');
	}
</script>

<svelte:head>
	<title>About JUMPFLIX — Parkour & Freerunning Cinema</title>
	<meta name="description" content={description} />
	<link rel="canonical" href="https://www.jumpflix.tv/about" />
	<meta property="og:title" content="About JUMPFLIX — Parkour & Freerunning Cinema" />
	<meta property="og:description" content={description} />
	<meta property="og:url" content="https://www.jumpflix.tv/about" />
</svelte:head>

<JsonLd
	value={{
		'@context': 'https://schema.org',
		'@type': 'AboutPage',
		url: 'https://www.jumpflix.tv/about',
		name: 'About JUMPFLIX',
		description,
		isPartOf: { '@id': 'https://www.jumpflix.tv/#website' },
		mainEntity: {
			'@type': 'Organization',
			'@id': 'https://www.jumpflix.tv/#organization',
			name: 'JUMPFLIX',
			url: 'https://www.jumpflix.tv/',
			description,
			logo: 'https://www.jumpflix.tv/images/jumpflix.webp'
		}
	}}
/>

<div class="mx-auto w-full max-w-6xl p-4 md:p-8">
	<div
		class="secret-achievement jf-surface mt-[50px] mb-6 overflow-hidden rounded-3xl border border-primary/30 p-6 md:p-8"
	>
		<div class="relative z-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
			<div>
				<p class="jf-display text-xl text-foreground md:text-3xl">{m.about_secretTitle()}</p>
				<p class="mt-2 text-sm text-muted-foreground md:text-base">
					{m.about_secretHint()}
				</p>
			</div>

			<img
				src="/images/jumpflix-secret.webp"
				alt=""
				loading="lazy"
				decoding="async"
				class="h-28 w-auto shrink-0 self-end object-contain md:h-32 md:self-auto"
			/>
		</div>
	</div>

	<div class="jf-surface mb-6 rounded-3xl p-6 md:p-8">
		<a
			href="/"
			class="inline-flex items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground"
		>
			<span aria-hidden="true">←</span>
			<span>{m.about_backToCatalog()}</span>
		</a>

		<h1 class="mt-4 text-3xl font-semibold tracking-tight md:text-5xl">{m.about_title()}</h1>
		<p class="mt-2 max-w-3xl text-sm text-muted-foreground md:text-base">
			{m.about_subtitle()}
		</p>
		<p class="mt-4 max-w-3xl text-sm leading-7 text-muted-foreground md:text-base">
			{description} Browse the <a href="/" class="underline underline-offset-4">full catalog</a>,
			<a href="/collections/documentaries" class="underline underline-offset-4"
				>parkour documentaries</a
			>,
			<a href="/collections/fiction-films" class="underline underline-offset-4">fiction films</a> or
			<a href="/collections/oldskool-classics" class="underline underline-offset-4"
				>oldskool classics</a
			>. Each title has its own page. Paid titles are marked, with links to their external
			providers.
		</p>

		<div class="mt-6 flex flex-wrap gap-2">
			{#each aboutSections as section}
				<a
					href={section.href}
					class="inline-flex items-center rounded-full border border-border bg-background/50 px-3 py-1.5 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground transition hover:border-foreground/30 hover:text-foreground"
				>
					{section.label}
				</a>
			{/each}
		</div>
	</div>

	<div id="story" class="jf-surface-soft rounded-3xl p-6 md:p-8 scroll-mt-24">
		<div class="max-w-3xl space-y-6 text-sm leading-7 text-foreground md:text-base">
			<h2 class="pt-2 text-xl font-semibold tracking-tight md:text-2xl">
				What did it evolve from?
			</h2>
			<p>
				It actually evolved from
				<a
					href="https://pkfr.nl"
					target="_blank"
					rel="noopener noreferrer"
					class="font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition hover:decoration-foreground"
					>pkfr.nl</a
				>
				— a Dutch community site I built to document and centralize parkour in the Netherlands. My friend
				Koen had this massive playlist of everything he thought was cool. I had another playlist with
				basically everything ever created in NL that was shared in Dutch WhatsApp groups. Between those
				two playlists, we kind of had a living archive.
			</p>
			<p>But playlists don’t feel like a home. They needed a space.</p>

			<p>
				At first, I wanted to build an endless live stream — like a 24/7 parkour TV channel. Just
				press play and let it roll. But then I realized… I haven’t watched TV in years. I don’t even
				own one.
			</p>
			<p>
				What I actually love is streaming films. But funnily enough, I still ended up building that
				lean-back version later as <a
					href="/autoplay"
					class="font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition hover:decoration-foreground"
				>autoplay mode</a
				> — perfect for gyms, chill areas, events, and shared spaces where you just want parkour
				running in the background.
			</p>

			<p>
				I’ve always loved the Popcorn Time catalog view. I love Stremio’s interface. I love how
				things darken when you’ve watched them. The structured “films and series” approach. The
				feeling of browsing something cinematic instead of scrolling social media.
			</p>
			<p>So I rebuilt that feeling — but for parkour.</p>
			<p>
				It didn’t start with a plan. It just started existing because I love coding, I love parkour,
				and I like films.
			</p>
			<p>Sometimes that’s enough.</p>

			<h2 class="pt-2 text-xl font-semibold tracking-tight md:text-2xl">Why JUMPFLIX?</h2>
			<p>
				I separated the project from <a
					href="https://pkfr.nl"
					target="_blank"
					rel="noopener noreferrer"
					class="font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition hover:decoration-foreground"
					>pkfr.nl</a
				> (I like separating my codebases anyway), and I realized this shouldn’t just be Dutch-focused.
				The idea was bigger.
			</p>
			<p>I love buying domain names, so I grabbed the first thing that popped into my head.</p>
			<p class="jf-display text-lg md:text-xl">JUMPFLIX was born.</p>

			<h2 class="pt-2 text-xl font-semibold tracking-tight md:text-2xl">
				What belongs in the catalog?
			</h2>
			<p>
				Still not so sure. This is open for <a
					href="https://github.com/m-a-x-s-e-e-l-i-g/jumpflix.tv/discussions"
					target="_blank"
					rel="noopener noreferrer"
					class="font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition hover:decoration-foreground"
				>discussion</a
				>.
				For now: key moments, influential projects, viral hits, personal favorites, commercial film about parkour, interesting ideas, and everything in between. I want it to be a mix of the important, the fun, and the weird.
			</p>

			<h2 class="pt-2 text-xl font-semibold tracking-tight md:text-2xl">Why popcorn?</h2>
			<p>
				The popcorn inspiration also became literal. Popcorn can jump insanely high compared to its
				size. No legs. No arms. That’s wild. Imagine how high it could jump if it had legs and arms.
			</p>
			<p class="jf-display text-lg md:text-xl">Boom. Logo.</p>

			<p>
				Since then I’ve been building it almost daily, every evening, for the past couple of months.
				Winter helps — when it’s dark and wet outside, it’s coding season.
			</p>

			<h2 id="vision" class="pt-2 text-xl font-semibold tracking-tight md:text-2xl scroll-mt-24">
				What’s the bigger vision?
			</h2>

			<p>
				I want JUMPFLIX to be the go-to place for anyone who loves parkour films — a structured, permanent
				archive of everything that’s been created worldwide, organized as films and series instead of
				random uploads, with watch tracking that respects long-form projects, curation by people who
				explain why it matters. And... context: athletes, creators, teams/crews, spots,
				soundtracks, and more.
			</p>

			<p>
				I want everything archived in a beautiful, fast UI — the same vibe as when you sit down to
				watch a movie.
			</p>

			<p>
				All code is open source. I’ll publish database backups too, so the project won’t just vanish
				if I ever get a life sentence for trespassing or breaking walls. I want it to be permanent.
			</p>

			<h2 class="pt-2 text-xl font-semibold tracking-tight md:text-2xl">Why does it matter?</h2>
			<p>
				Because right now everyone is focused on Instagram. Endless insane clips. Constant dopamine.
				And then two days later? Forgotten.
			</p>
			<p>Saved films matter. Long-form projects matter. That’s legacy. Not instant likes.</p>
			<p>
				When you Google “parkour films” you’ll see the same handful of projects over and over. It’s
				been like that for years.
			</p>
			<p>But that’s not the full picture.</p>
			<p>
				I want people to see the real parkour. The deep cuts. The addictive wall-touching stuff. The
				projects that shaped styles but never got algorithm love.
			</p>
			<p class="jf-display text-lg md:text-xl">
				This is about preservation. This is about culture.
			</p>
			<p class="text-muted-foreground">
				Not social media. Not algorithm chaos. More like: a cinematic museum for parkour.
			</p>

			<h2 class="pt-2 text-xl font-semibold tracking-tight md:text-2xl">Is it really just for fun?</h2>
			<p>
				Yes. It’s a passion project. I’m not trying to build a business here. I just want to create
				something cool that I (and other parkour fans) can enjoy.
			</p>
			<h2 class="pt-2 text-xl font-semibold tracking-tight md:text-2xl">Dreams?</h2>
			<p>
				Get donations, fund creators/athletes to make even higher quality content..
			</p>
		</div>
	</div>

	<div id="autoplay" class="jf-surface mt-6 rounded-3xl p-6 md:mt-8 md:p-8 scroll-mt-24">
		<div class="max-w-3xl space-y-6 text-sm leading-7 text-foreground md:text-base">
			<h2 class="text-2xl font-semibold tracking-tight md:text-3xl">Autoplay mode</h2>
			<p>
				JUMPFLIX also has an autoplay mode for situations where nobody wants to browse, click around,
				or think about what to put on next.
			</p>
			<p>
				It is meant for shops, events, jams, gyms, community spaces, or any screen that just needs a
				steady stream of cool parkour videos in the background.
			</p>
			<p>
				Open <a
					href="/autoplay"
					class="font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition hover:decoration-foreground"
					>/autoplay</a
				> and it will keep shuffling through Session-type videos with a clean player view, a simple skip
				button, and a small now-playing panel.
			</p>
			<p class="text-muted-foreground">
				The point is passive display: set it up on a TV, projector, or kiosk screen and let the vibe run.
				Less like choosing a film night, more like giving a space a living parkour reel.
			</p>
		</div>
	</div>

	<div id="video-map" class="jf-surface mt-6 rounded-3xl p-6 md:mt-8 md:p-8 scroll-mt-24">
		<div class="max-w-3xl space-y-6 text-sm leading-7 text-foreground md:text-base">
			<h2 class="text-2xl font-semibold tracking-tight md:text-3xl">Video map</h2>
			<p>
				The video map is made for discovery through place, not just title search. Instead of digging through
				lists, you can explore the catalog geographically and find the films and series connected to each spot.
			</p>
			<p>
				Nearby locations are grouped into clustered pins with counts, so dense areas stay readable. Zoom in to
				split clusters, select a spot, and open the linked videos directly from that location.
			</p>
			<p>
				The same map context now appears in movie and series detail views, so spot chapters are easier to read
				without leaving the page.
			</p>
			<div class="rounded-2xl border border-primary/35 bg-primary/10 p-4 md:p-5">
				<p class="text-sm text-muted-foreground md:text-base">Want to browse the catalog by location?</p>
				<a
					href="/video-map"
					class="mt-3 inline-flex items-center gap-2 rounded-xl border border-primary/45 bg-background/70 px-4 py-2 text-sm font-semibold text-foreground transition hover:-translate-y-0.5 hover:border-primary/70 hover:bg-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
				>
					Open Video Map
					<span aria-hidden="true">-></span>
				</a>
			</div>
		</div>
	</div>

	<div id="transparency" class="jf-surface mt-6 rounded-3xl p-6 md:mt-8 md:p-8 scroll-mt-24">
		<div class="max-w-3xl space-y-6 text-sm leading-7 text-foreground md:text-base">
			<h2 class="text-2xl font-semibold tracking-tight md:text-3xl">Costs & transparency</h2>
			<p>
				I want the financial side of JUMPFLIX to stay visible too: what it costs to run, what gets
				sponsored, and whether donations offset any of that.
			</p>
			<div class="grid gap-3 md:grid-cols-3">
				<div class="rounded-2xl border border-border bg-background/40 p-4">
					<div class="text-xs uppercase tracking-[0.16em] text-muted-foreground">Approx. costs</div>
					<div class="mt-2 text-lg font-semibold text-foreground">
						{formatEuro(fundingSummary.totalCostsEur)}
					</div>
					<div class="mt-1 text-xs text-muted-foreground">Converted to EUR for the summary</div>
				</div>
				<div class="rounded-2xl border border-border bg-background/40 p-4">
					<div class="text-xs uppercase tracking-[0.16em] text-muted-foreground">Approx. donations</div>
					<div class="mt-2 text-lg font-semibold text-foreground">
						{formatEuro(fundingSummary.totalDonationsEur)}
					</div>
				</div>
				<div class="rounded-2xl border border-border bg-background/40 p-4">
					<div class="text-xs uppercase tracking-[0.16em] text-muted-foreground">Approx. net</div>
					<div class="mt-2 text-lg font-semibold text-foreground">
						{formatEuro(fundingSummary.netBalanceEur)}
					</div>
					<div class="mt-1 text-xs text-muted-foreground">
						{fundingSummary.costsCount + fundingSummary.donationsCount} entries logged
					</div>
				</div>
			</div>
			<p class="text-muted-foreground">
				Netlify hosting is currently on a sponsored open source plan, and Supabase is still on the free
				tier. OpenAI usage and Bunny.net bills now import from billing automatically when server access is
				configured.
			</p>
			<p>
				<a
					href="/costs"
					class="font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition hover:decoration-foreground"
				>
					Open the full costs & donations page
				</a>
				for the detailed history and future monthly reporting.
			</p>
		</div>
	</div>

	<div id="contribute" class="jf-surface mt-6 rounded-3xl p-6 md:mt-8 md:p-8 scroll-mt-24">
		<div class="max-w-3xl space-y-6 text-sm leading-7 text-foreground md:text-base">
			<h2 class="text-2xl font-semibold tracking-tight md:text-3xl">Want to contribute?</h2>
			<p>
				The best contributions are usually the nerdy catalog-improving ones: adding spots to videos,
				assigning the right facets, correcting or completing artist and athlete info, and filling in the
				missing details that make the archive actually useful.
			</p>
			<p>
				If you&apos;re logged in, you can already do a lot of this directly with the edit tool — the pencil
				icon around the site.
			</p>
			<p>
				You can suggest a missing film and follow its status in the
				<a class="underline underline-offset-4" href={localizeHref('/submissions')}>public submission queue</a>.
			</p>

			<div class="rounded-2xl border border-border bg-background/40 p-5">
				<h3 class="text-lg font-semibold tracking-tight text-foreground md:text-xl">How the XPop system works</h3>
				<p class="mt-2 text-sm leading-6 text-muted-foreground md:text-base">
					XPop is a lightweight reward layer to make archive work feel more fun without turning JUMPFLIX into social media. It tracks meaningful actions that improve discovery and preservation.
				</p>
				<ul class="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground md:text-base">
					<li>Watching items marks progress and earns XPop.</li>
					<li>Rating and reviewing items earns additional XPop.</li>
					<li>Content suggestions only add XPop once they are approved.</li>
					<li>Facet suggestions award XPop per facet type changed (e.g. setting the type and the environment in one submission earns the same as two separate submissions).</li>
					<li>Spot suggestions award XPop per spot — each spot submission earns XPop, so adding more spots to a video earns more in total.</li>
					<li>Track suggestions award XPop per song added, edited, or removed.</li>
				</ul>
				<p class="mt-3 text-sm leading-6 text-muted-foreground md:text-base">
					That keeps the score focused on contributions that are verified and useful to the catalog.
				</p>
			</div>

			<ul class="list-disc space-y-2 pl-5 text-muted-foreground">
				<li>
					For structure ideas, feature requests, new facets, tools, random thoughts, or questions:
					<a
						href="https://github.com/m-a-x-s-e-e-l-i-g/jumpflix.tv/discussions"
						target="_blank"
						rel="noopener noreferrer"
						class="font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition hover:decoration-foreground"
						>GitHub Discussions</a
					>
				</li>
				<li>
					For code contributions:
					<a
						href="https://github.com/m-a-x-s-e-e-l-i-g/jumpflix.tv"
						target="_blank"
						rel="noopener noreferrer"
						class="font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition hover:decoration-foreground"
						>the repository</a
					>
				</li>
				<li>
					For bugs or concrete issues:
					<a
						href="https://github.com/m-a-x-s-e-e-l-i-g/jumpflix.tv/issues"
						target="_blank"
						rel="noopener noreferrer"
						class="font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition hover:decoration-foreground"
						>GitHub Issues</a
					>
				</li>
			</ul>
			<p class="text-muted-foreground">
				You can also contact me on Instagram, but I strongly prefer keeping things in the links above so
				ideas, fixes, and context don&apos;t disappear into DMs.
			</p>
		</div>
	</div>

	<div id="about-me" class="jf-surface mt-6 rounded-3xl p-6 md:mt-8 md:p-8 scroll-mt-24">
		<div class="text-center">
			<h2 class="text-2xl font-semibold tracking-tight md:text-4xl">About Me</h2>
			<div class="mx-auto mt-3 h-1 w-24 rounded bg-foreground/90" aria-hidden="true"></div>
		</div>

		<div class="mt-8 grid gap-8 md:grid-cols-2 md:items-start">
			<div class="space-y-6 text-sm leading-7 text-muted-foreground md:text-base">
				<p class="text-foreground">
					I&apos;m Max — a web developer, creator, and parkour athlete from Bergen op Zoom 🇳🇱.
				</p>
				<p>
					I spend most of my time building digital tools, coding ideas into reality, and enjoying
					life offline through parkour, photography, and creative side projects under the name
					<span class="font-semibold text-foreground">MAXmade</span>.
				</p>
				<p>
					I like to keep things simple, fast, and fun — whether it&apos;s in code or daily life.
				</p>
				<p>
					For the curious:
					<a
						href="https://www.maxmade.nl"
						target="_blank"
						rel="noopener noreferrer"
						class="ml-1 font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition hover:decoration-foreground"
						>MAXmade.nl</a
					>
				</p>

				<img
					src="/images/signature-max.svg"
					alt="Max signature"
					class="mt-8 h-12 w-auto opacity-90"
					loading="lazy"
				/>
			</div>

			<div class="space-y-3">
				<div class="overflow-hidden rounded-2xl border border-border bg-background/40">
					<div class="aspect-video">
						<video autoplay muted loop playsinline preload="metadata" class="h-full w-full object-cover">
							<source src="/images/parkour.mp4" type="video/mp4" />
						</video>
					</div>
				</div>
				<p class="text-xs text-muted-foreground">{m.about_thisIsMe()}</p>
			</div>
		</div>
	</div>
</div>

<style>
	.secret-achievement {
		position: relative;
		isolation: isolate;
	}

	.secret-achievement::before {
		content: '';
		position: absolute;
		inset: -22%;
		pointer-events: none;
		background:
			radial-gradient(
				640px circle at 18% 30%,
				color-mix(in oklch, var(--primary) 28%, transparent),
				transparent 62%
			),
			radial-gradient(
				560px circle at 82% 10%,
				color-mix(in oklch, var(--primary) 20%, transparent),
				transparent 58%
			),
			radial-gradient(
				720px circle at 55% 120%,
				color-mix(in oklch, var(--foreground) 8%, transparent),
				transparent 55%
			),
			linear-gradient(
				135deg,
				color-mix(in oklch, var(--primary) 10%, transparent),
				transparent 48%,
				color-mix(in oklch, var(--primary) 7%, transparent)
			);
		opacity: 0.95;
		animation: secret-pulse 7.5s ease-in-out infinite;
	}

	.secret-achievement::after {
		content: '';
		position: absolute;
		inset: -65%;
		pointer-events: none;
		background: linear-gradient(
			110deg,
			transparent 40%,
			color-mix(in oklch, var(--foreground) 22%, transparent) 50%,
			transparent 60%
		);
		filter: blur(10px);
		mix-blend-mode: overlay;
		opacity: 0;
		transform: translateX(-60%) rotate(12deg);
		animation: secret-sheen 3.1s ease-in-out infinite;
	}

	@keyframes secret-pulse {
		0%,
		100% {
			transform: translate3d(0, 0, 0) scale(1);
			opacity: 0.9;
		}
		50% {
			transform: translate3d(0, -1%, 0) scale(1.02);
			opacity: 1;
		}
	}

	@keyframes secret-sheen {
		0% {
			opacity: 0;
			transform: translateX(-60%) rotate(12deg);
		}
		18% {
			opacity: 0.35;
		}
		50% {
			opacity: 0.5;
		}
		82% {
			opacity: 0.35;
		}
		100% {
			opacity: 0;
			transform: translateX(60%) rotate(12deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.secret-achievement::before,
		.secret-achievement::after {
			animation: none;
		}
	}
</style>
