<script lang="ts">
	import { goto } from '$app/navigation';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { getUrlForItem } from '$lib/tv/slug';
	import {
		computeProfileWatchSummary,
		itemMatchesPersonRole,
		personCreditSummary
	} from '$lib/tv/person-credits';
	import { watchHistoryVersion } from '$lib/tv/watchHistory';
	import Check from '@lucide/svelte/icons/check';
	import TvCatalogList from '$lib/tv/TvCatalogList.svelte';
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

	const filters = [
		{ role: 'all', label: 'All roles' },
		{ role: 'athlete', label: 'Athlete' },
		{ role: 'creator', label: 'Creator' }
	] as const;
	let selection = $state<{ slug: string; role: (typeof filters)[number]['role'] }>();
	const items = $derived(credits.items ?? []);
	const roles = $derived(
		items.map((item) => ({ item, ...itemMatchesPersonRole(item, credits.slug) }))
	);
	const athleteCount = $derived(roles.filter(({ athlete }) => athlete).length);
	const creatorCount = $derived(roles.filter(({ creator }) => creator).length);
	const watchSummary = $derived(computeProfileWatchSummary(items, $watchHistoryVersion));
	const canFilter = $derived(athleteCount > 0 && creatorCount > 0);
	const activeRole = $derived(
		canFilter && selection?.slug === credits.slug ? selection.role : 'all'
	);
	const visible = $derived(
		roles.filter((entry) => activeRole === 'all' || entry[activeRole]).map(({ item }) => item)
	);
	const badgesByItem = $derived(
		new Map(
			roles.map(({ item, athlete, creator }) => [
				item,
				[athlete ? 'Athlete' : '', creator ? 'Creator' : ''].filter(Boolean)
			])
		)
	);

	function openTitle(item: ContentItem) {
		void goto(localizeHref(getUrlForItem(item)));
	}
</script>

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
			{#if canFilter}
				<div class="flex flex-wrap gap-2" role="group" aria-label="Filter film credits by role">
					{#each filters as { role, label } (role)}
						<button
							type="button"
							class="credit-control"
							aria-pressed={activeRole === role}
							onclick={() => (selection = { slug: credits.slug, role })}
						>
							<Check
								class={activeRole === role ? 'size-3.5' : 'invisible size-3.5'}
								aria-hidden="true"
							/>
							{label}
						</button>
					{/each}
				</div>
			{/if}
			<TvCatalogList
				visibleContent={visible}
				onSelect={openTitle}
				posterBadges={(item) => badgesByItem.get(item) ?? []}
			/>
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
	.credit-stats dt {
		color: var(--jf-ink-muted);
	}
	.credit-stats dd {
		font-weight: 650;
		font-variant-numeric: tabular-nums;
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
		min-height: 2.75rem;
		align-items: center;
		gap: 0.3rem;
		padding-inline: 0.65rem;
		border: 1px solid var(--jf-frame);
		border-radius: 999px;
		color: var(--jf-ink-muted);
		font-size: 0.875rem;
		font-weight: 600;
		cursor: pointer;
	}
	.credit-control:hover {
		border-color: var(--jf-frame-strong);
		color: var(--foreground);
	}
	.credit-control[aria-pressed='true'] {
		background: oklch(0.93 0.024 56);
		border-color: oklch(0.93 0.024 56);
		color: oklch(0.22 0.035 28);
	}
	.credit-control:focus-visible {
		outline: 2px solid var(--foreground);
		outline-offset: 3px;
	}
</style>
