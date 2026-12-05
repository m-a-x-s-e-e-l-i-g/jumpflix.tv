<script lang="ts">
	import { localizeHref } from '$lib/paraglide/runtime';
	import * as m from '$lib/paraglide/messages';
	import type { FeedDefinition } from './feeds';

	export let logoTilt = 0;
	export let collection: FeedDefinition | null = null;
	let mascotGreeting = 0;

	function handleStartWatching(event: MouseEvent) {
		event.preventDefault();
		const searchSection = document.getElementById('search');
		if (searchSection) {
			searchSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}
	}
</script>

<div class="hero-shell" class:hero-shell--collection={Boolean(collection)}>
	<div class="hero-grid">
		<div class="hero-main">
			<div class="hero-logo-stack">
				<a
					href={localizeHref('/')}
					aria-label="Go to homepage"
					data-sveltekit-reload
					class="hero-logo-link"
					on:mouseenter={() => mascotGreeting++}
					on:focus={() => mascotGreeting++}
				>
					{#key mascotGreeting}
						<span class="mascot-jump" aria-hidden="true">
							<img src="/images/jumpflix-jump.webp" alt="" width="112" height="112" />
						</span>
					{/key}
				</a>
				<svelte:element this={collection ? 'div' : 'h1'} class="hero-logo-text">
					<span style={`--logo-scroll-tilt: ${logoTilt.toFixed(3)}deg;`}>JUMPFLIX</span>
				</svelte:element>
			</div>

			<svelte:element this={collection ? 'h1' : 'h2'} class="hero-title jf-display"
				>{collection ? collection.title() : m.tv_heroHeading()}</svelte:element
			>
			<p class="hero-dek">{collection ? collection.introduction() : m.tv_heroTagline()}</p>

			{#if !collection}<div class="hero-actions">
					<a href={localizeHref('/#search')} on:click={handleStartWatching} class="hero-cta">
						{m.tv_heroCtaWatch()}
						<svg
							xmlns="http://www.w3.org/2000/svg"
							width="22"
							height="22"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
							><path stroke="none" d="M0 0h24v24H0z" fill="none" /><path d="M12 5l0 14" /><path
								d="M18 13l-6 6"
							/><path d="M6 13l6 6" /></svg
						>
					</a>
					<a
						href={localizeHref('/submissions')}
						class="inline-flex items-center rounded-full border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold tracking-[0.2em] text-white/80 uppercase transition hover:border-white/60 hover:text-white"
					>
						{m.tv_heroCtaSubmit()}
					</a>
					<a href="/discover" data-sveltekit-reload class="hero-guide-link">
						{m.tv_heroCtaGuide()}
					</a>
				</div>{/if}
		</div>
	</div>
</div>

<style>
	.hero-guide-link {
		font-size: 0.875rem;
		color: var(--muted-foreground);
		text-underline-offset: 4px;
	}

	.hero-guide-link:hover {
		color: var(--foreground);
	}

	.hero-shell {
		position: relative;
		z-index: 10;
		margin: 0;
		max-width: none;
		padding: 0 clamp(1.5rem, 3vw, 3.75rem) 2.5rem;
	}

	.hero-grid {
		display: grid;
		gap: 3.5rem;
		grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
		align-items: center;
	}

	.hero-main {
		display: grid;
		gap: 1.25rem;
		text-align: center;
		justify-items: center;
	}

	.hero-logo-stack {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.4rem;
	}
	.hero-logo-text > span {
		display: inline-block;
		color: #e63b28;
		font-weight: 800;
		transform: perspective(100px) rotateX(calc(31deg + var(--logo-scroll-tilt, 0deg))) scaleX(1.04);
		transform-origin: center top;
		filter: saturate(110%) contrast(110%);
		text-shadow: var(--hero-logo-text-shadow);
	}
	.hero-logo-text {
		font-family: 'Bebas Neue', 'Anton', 'Archivo Black', sans-serif;
		font-size: clamp(2.1rem, 4vw, 4.2rem);
		letter-spacing: 0.14em;
		text-transform: uppercase;
		text-align: center;
		line-height: 0.86;
		user-select: none;
	}

	.hero-shell--collection .hero-title {
		font-size: clamp(3rem, 6.5vw, 5rem);
	}

	.hero-title {
		font-size: clamp(2.6rem, 5vw, 4.6rem);
		color: var(--jf-ink);
		line-height: 1.02;
		text-shadow: 0 20px 45px rgba(2, 6, 23, 0.75);
	}

	.hero-dek {
		max-width: 480px;
		font-size: 0.95rem;
		line-height: 1.7;
		color: rgba(226, 232, 240, 0.72);
	}

	.hero-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
		justify-content: center;
	}

	.hero-cta {
		display: inline-flex;
		align-items: end;
		gap: 0.75rem;
		border-radius: 999px;
		background: linear-gradient(120deg, rgba(229, 9, 20, 0.95), rgba(229, 9, 20, 0.7));
		padding: 0.85rem 1.8rem;
		font-size: 0.78rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.2em;
		color: #fff;
		box-shadow: 0 25px 50px -24px rgba(229, 9, 20, 0.75);
		transition:
			transform 0.2s ease,
			box-shadow 0.2s ease;
	}

	.hero-cta:hover {
		transform: translateY(-2px);
		box-shadow: 0 30px 60px -26px rgba(229, 9, 20, 0.85);
	}

	.hero-cta:focus-visible {
		outline: 2px solid rgba(255, 255, 255, 0.85);
		outline-offset: 6px;
	}

	@media (max-width: 640px) {
		.hero-shell {
			padding: 2rem 1.25rem 1.5rem;
		}

		.hero-logo-text {
			font-size: clamp(1.4rem, 9vw, 3.2rem);
			letter-spacing: 0.12em;
		}

		.hero-shell--collection .hero-title {
			font-size: clamp(2.5rem, 9vw, 3.3rem);
		}

		.hero-actions {
			flex-direction: column;
			align-items: center;
		}
	}
	.hero-logo-link {
		display: inline-flex;
	}
	.hero-logo-link:focus-visible {
		outline: 2px solid rgba(255, 255, 255, 0.85);
		outline-offset: 6px;
	}
	.mascot-jump img {
		display: block;
		width: 112px;
		height: 112px;
		object-fit: cover;
		object-position: 0% center;
	}

	@media (prefers-reduced-motion: no-preference) {
		.mascot-jump {
			animation: jump-arc 1.3s ease-in-out;
		}
		.mascot-jump img {
			animation: jump-poses 1.3s step-end;
		}
	}

	/* Six equally spaced cels: stand, crouch, push off, tuck, land, blink. */
	@keyframes jump-poses {
		0%, 100% { object-position: 0% center; }
		24% { object-position: 20% center; }
		42% { object-position: 40% center; }
		52% { object-position: 60% center; }
		70% { object-position: 80% center; }
		85% { object-position: 100% center; }
		94% { object-position: 0% center; }
	}
	@keyframes jump-arc {
		0%, 42%, 70%, 100% { transform: translateY(0); }
		55% { transform: translateY(-12px); }
	}
</style>
