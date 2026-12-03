<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { catalogView, gridScale } from '$lib/tv/store';
	import { getUrlForItem } from '$lib/tv/slug';
	import {
		computeProfileWatchSummary,
		itemMatchesPersonRole,
		personCreditSummary
	} from '$lib/tv/person-credits';
	import { watchHistoryVersion } from '$lib/tv/watchHistory';
	import TvCatalogGrid from '$lib/tv/TvCatalogGrid.svelte';
	import TvCatalogList from '$lib/tv/TvCatalogList.svelte';
	import ContentCard from '$lib/tv/ContentCard.svelte';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import List from '@lucide/svelte/icons/list';
	import type { ContentItem } from '$lib/tv/types';
	import type { Snippet } from 'svelte';

	let {
		credits,
		children
	}: {
		credits: {
			slug: string;
			name: string;
			items: ContentItem[] | null;
		};
		children?: Snippet;
	} = $props();

	let showAthlete = $state(true);
	let showCreator = $state(true);
	let gridElement = $state<HTMLElement | null>(null);
	let width = $state(0);
	let mounted = $state(false);
	const view = $derived(mounted ? $catalogView : 'grid');
	const isMobile = $derived(width > 0 && width < 768);
	onMount(() => {
		mounted = true;
	});
	const items = $derived(credits.items ?? []);
	const roles = $derived(
		items.map((item) => ({ item, ...itemMatchesPersonRole(item, credits.slug) }))
	);
	const athleteCount = $derived(roles.filter(({ athlete }) => athlete).length);
	const creatorCount = $derived(roles.filter(({ creator }) => creator).length);
	const watchSummary = $derived(computeProfileWatchSummary(items, $watchHistoryVersion));
	const visible = $derived(
		roles
			.filter(({ athlete, creator }) => (athlete && showAthlete) || (creator && showCreator))
			.map(({ item }) => item)
	);

	function openTitle(item: ContentItem) {
		void goto(localizeHref(getUrlForItem(item)));
	}
</script>

<svelte:window bind:innerWidth={width} />

<section id="credits" aria-labelledby="credits-title">
	<div class="credit-intro">
		<h2 id="credits-title">Film credits</h2>
		{#if items.length}
			<p class="text-sm text-muted-foreground">
				{personCreditSummary(credits.name, !!creatorCount, !!athleteCount)}
			</p>
			<dl class="credit-stats">
				<div>
					<dt>Starring in</dt>
					<dd>{athleteCount}</dd>
				</div>
				<div>
					<dt>Created</dt>
					<dd>{creatorCount}</dd>
				</div>
				<div>
					<dt>You watched</dt>
					<dd>{watchSummary ? `${watchSummary.percent}%` : '—'}</dd>
				</div>
			</dl>
		{/if}
		{@render children?.()}
	</div>
	<div class="credit-catalog">
		{#if credits.items === null}
			<p class="text-muted-foreground">Film credits are temporarily unavailable.</p>
		{:else if !items.length}
			<p class="text-muted-foreground">No catalog credits available for {credits.name}.</p>
		{/if}
		{#if items.length}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="flex flex-wrap gap-2" role="group" aria-label="Credit roles">
					{#if athleteCount}
						<button
							type="button"
							class="credit-control"
							aria-pressed={showAthlete}
							onclick={() => (showAthlete = !showAthlete)}>Athlete</button
						>
					{/if}
					{#if creatorCount}
						<button
							type="button"
							class="credit-control"
							aria-pressed={showCreator}
							onclick={() => (showCreator = !showCreator)}>Creator</button
						>
					{/if}
				</div>
				<div class="flex flex-wrap items-center gap-2" role="group" aria-label="Credits view">
					<button
						type="button"
						class="credit-control"
						aria-label="Grid view"
						aria-pressed={view === 'grid'}
						onclick={() => catalogView.set('grid')}><LayoutGrid class="size-4" /></button
					>
					<button
						type="button"
						class="credit-control"
						aria-label="List view"
						aria-pressed={view === 'list'}
						onclick={() => catalogView.set('list')}><List class="size-4" /></button
					>
					{#if items.length > 1 && width >= 768 && view === 'grid'}
						<label class="flex items-center gap-2 text-sm text-muted-foreground">
							Zoom
							<input
								type="range"
								min="0.8"
								max="1"
								step="0.1"
								value={$gridScale}
								oninput={(event) => gridScale.set(event.currentTarget.valueAsNumber)}
							/>
						</label>
					{/if}
				</div>
			</div>
			{#if !visible.length}
				<p class="text-muted-foreground">Choose a role to see its credits.</p>
			{:else if view === 'list'}
				<TvCatalogList visibleContent={visible} onSelect={openTitle} />
			{:else if items.length === 1}
				{@const item = visible[0]}
				<div class="featured-credit">
					<div class="credit-poster">
						<ContentCard {item} onSelect={openTitle} {isMobile} priority />
					</div>
					<div class="credit-copy">
						<p class="credit-meta">
							{item.type === 'movie'
								? ['Film', item.year, item.duration].filter(Boolean).join(' · ')
								: 'Series'}
						</p>
						<h3 class="jf-display"><a href={localizeHref(getUrlForItem(item))}>{item.title}</a></h3>
						{#if item.description}<p class="synopsis">{item.description}</p>{/if}
					</div>
				</div>
			{:else}
				<TvCatalogGrid
					bind:gridElement
					visibleContent={visible}
					onSelect={openTitle}
					gridScale={isMobile ? 1 : $gridScale}
					{isMobile}
				/>
			{/if}
		{/if}
	</div>
</section>

<style>
	#credits {
		align-items: start;
	}
	.credit-intro,
	.credit-catalog {
		display: grid;
		min-width: 0;
		gap: 1rem;
	}
	.credit-stats {
		display: grid;
		gap: 0.35rem;
		max-width: 25rem;
	}
	.credit-stats div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		border-bottom: 1px solid var(--border);
		padding-block: 0.35rem;
	}
	.credit-stats dt,
	.synopsis {
		color: var(--jf-ink-muted);
	}
	.credit-stats dd {
		font-weight: 650;
		font-variant-numeric: tabular-nums;
	}
	.featured-credit {
		display: flex;
		align-items: center;
		gap: clamp(1rem, 3vw, 2.5rem);
	}
	.credit-poster {
		flex: 0 0 min(38%, 13rem);
		min-width: 0;
		--card-ratio: 2 / 3;
	}
	.credit-copy {
		min-width: 0;
		display: grid;
		gap: 0.65rem;
	}
	.credit-copy h3 {
		font-size: clamp(1.35rem, 3vw, 2.4rem);
		line-height: 1.15;
		overflow-wrap: anywhere;
	}
	.credit-copy a:hover {
		text-decoration: underline;
	}
	.credit-meta {
		color: var(--jf-ink-muted);
		text-transform: uppercase;
		letter-spacing: 0.1em;
		font-size: 0.72rem;
	}
	.synopsis {
		display: -webkit-box;
		line-clamp: 4;
		-webkit-line-clamp: 4;
		-webkit-box-orient: vertical;
		overflow: hidden;
		max-width: 52ch;
		line-height: 1.55;
	}
	.credit-catalog :global(.catalog-shell) {
		padding: 0;
	}
	@media (max-width: 40rem) {
		.credit-stats {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: 0.75rem;
		}
		.credit-stats div {
			flex-direction: column-reverse;
			gap: 0.2rem;
		}
		.credit-stats dt {
			font-size: 0.8rem;
		}
	}
	@media (min-width: 54rem) {
		#credits {
			grid-template-columns: minmax(13rem, 1fr) minmax(0, 3fr);
			column-gap: clamp(2rem, 6vw, 5rem);
		}
	}

	.credit-control {
		display: inline-flex;
		min-height: 2.5rem;
		align-items: center;
		padding-inline: 0.7rem;
		border: 1px solid var(--border);
		border-radius: 0.45rem;
		color: var(--muted-foreground);
		font-size: 0.875rem;
		cursor: pointer;
	}
	.credit-control[aria-pressed='true'],
	.credit-control:hover {
		background: var(--muted);
		color: var(--foreground);
	}
</style>
