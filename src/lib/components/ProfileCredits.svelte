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
	import Instagram from '@lucide/svelte/icons/instagram';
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
			instagramHandles: string[];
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

<section id="credits" aria-labelledby="credits-title" class="mt-10 grid scroll-mt-4 gap-4">
	<h2 id="credits-title" class="text-2xl font-semibold tracking-tight sm:text-3xl">
		Creator & athlete credits
	</h2>
	{#if credits.items === null}
		<p class="text-muted-foreground">Film credits are temporarily unavailable.</p>
	{:else if !items.length}
		<p class="text-muted-foreground">No catalog credits available for {credits.name}.</p>
	{:else}
		<p class="text-sm text-muted-foreground">
			{personCreditSummary(credits.name, !!creatorCount, !!athleteCount)}
		</p>
		<dl class="grid grid-cols-3 gap-3 border-y border-border py-3">
			<div class="flex flex-col-reverse gap-1">
				<dt class="text-sm text-muted-foreground">Starring in</dt>
				<dd class="text-2xl font-semibold tabular-nums">{athleteCount}</dd>
			</div>
			<div class="flex flex-col-reverse gap-1">
				<dt class="text-sm text-muted-foreground">Created</dt>
				<dd class="text-2xl font-semibold tabular-nums">{creatorCount}</dd>
			</div>
			<div class="flex flex-col-reverse gap-1">
				<dt class="text-sm text-muted-foreground">You watched</dt>
				<dd class="text-2xl font-semibold tabular-nums">
					{watchSummary ? `${watchSummary.percent}%` : '—'}
				</dd>
			</div>
		</dl>
	{/if}
	{#if credits.instagramHandles.length}
		<div class="flex flex-wrap gap-2">
			{#each credits.instagramHandles as handle (handle)}
				<a
					href={`https://instagram.com/${handle}`}
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex min-h-9 items-center gap-2 rounded-full border border-border px-3 text-sm hover:bg-muted"
				>
					<Instagram class="size-4" aria-hidden="true" /> @{handle}
				</a>
			{/each}
		</div>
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
				{#if width >= 768 && view === 'grid'}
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
	{@render children?.()}
</section>

<style>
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
