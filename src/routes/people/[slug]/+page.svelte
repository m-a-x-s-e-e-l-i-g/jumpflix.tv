<script lang="ts">
	import { onDestroy } from 'svelte';
	import { browser } from '$app/env';
	import { get } from 'svelte/store';
	import { enhance } from '$app/forms';
	import { localizeHref } from '$lib/paraglide/runtime';
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import type { PageProps } from './$types';
	import { searchQuery, selectedFacets, showPaid, showWatched, sortBy } from '$lib/tv/store';

	let { data, form }: PageProps = $props();
	let signInOpen = $state(false);

	let previousQuery: string | null = null;
	let previousFacets: any = null;
	let previousShowPaid: boolean | null = null;
	let previousShowWatched: boolean | null = null;
	let previousSortBy: any = null;

	const roleLabel = $derived(
		data.roles.creator && data.roles.athlete
			? 'Creator & Athlete'
			: data.roles.creator
				? 'Creator'
				: 'Athlete'
	);

	if (browser) {
		previousQuery = get(searchQuery);
		previousFacets = get(selectedFacets);
		previousShowPaid = get(showPaid);
		previousShowWatched = get(showWatched);
		previousSortBy = get(sortBy);
		searchQuery.set('');
		selectedFacets.set({});
		showPaid.set(true);
		showWatched.set(true);
		sortBy.set('default');
	}

	onDestroy(() => {
		if (previousQuery !== null) searchQuery.set(previousQuery);
		if (previousFacets !== null) selectedFacets.set(previousFacets);
		if (previousShowPaid !== null) showPaid.set(previousShowPaid);
		if (previousShowWatched !== null) showWatched.set(previousShowWatched);
		if (previousSortBy !== null) sortBy.set(previousSortBy);
	});
</script>

<svelte:head>
	<title>{data.name} — {roleLabel} — JUMPFLIX</title>
	<meta
		name="description"
		content={data.roles.creator && data.roles.athlete
			? `All films and series featuring or created by ${data.name}.`
			: data.roles.creator
				? `All films and series created by ${data.name}.`
				: `All films and series featuring ${data.name}.`}
	/>
	<link rel="canonical" href={`https://www.jumpflix.tv/people/${data.slug}`} />
	<meta property="og:title" content={`${data.name} — ${roleLabel} — JUMPFLIX`} />
	<meta
		property="og:description"
		content={data.roles.creator && data.roles.athlete
			? `All films and series featuring or created by ${data.name}.`
			: data.roles.creator
				? `All films and series created by ${data.name}.`
				: `All films and series featuring ${data.name}.`}
	/>
	<meta property="og:url" content={`https://www.jumpflix.tv/people/${data.slug}`} />
</svelte:head>

{#if data.claimsAvailable}
	<div id="claim-profile" class="mt-4 grid justify-items-start gap-2 text-sm">
		{#if data.linkedMemberId}
			<a
				href={localizeHref(`/profile/${data.linkedMemberId}`)}
				class="inline-flex items-center gap-2 font-semibold hover:underline"
			>
				<BadgeCheck class="size-5 text-primary" aria-hidden="true" />
				Verified member profile
			</a>
		{/if}
		{#if form?.message}<p role="status">{form.message}</p>{/if}
		{#if data.ownClaimStatus}
			<form
				class="flex flex-wrap items-center gap-3"
				method="POST"
				action="?/claim#claim-profile"
				use:enhance
			>
				{#if data.ownClaimStatus === 'approved'}
					<button class="claim-link" name="command" value="unlink">Unlink my profile</button>
				{:else if data.ownClaimStatus === 'pending'}
					<span class="text-muted-foreground">Your claim is under review.</span>
					<button class="claim-link" name="command" value="withdraw">Withdraw claim</button>
				{:else}
					<span class="text-muted-foreground">Your claim was declined.</span>
					<button class="claim-link" name="command" value="dismiss">Clear claim</button>
				{/if}
			</form>
		{:else if !data.linkedMemberId}
			{#if data.user}
				<details class="w-full max-w-lg">
					<summary class="claim-link cursor-pointer">Claim these credits</summary>
					<form
						class="mt-3 grid justify-items-start gap-3"
						method="POST"
						action="?/claim#claim-profile"
						use:enhance
					>
						<label class="grid w-full gap-2">
							<span>How can we verify these are your credits?</span>
							<textarea
								class="w-full rounded-md border border-border bg-background px-3 py-2"
								name="evidence"
								minlength="10"
								maxlength="1000"
								required
								rows="3"
								placeholder="A website or social profile you control, and how it relates to these credits"
							></textarea>
						</label>
						<p class="text-muted-foreground">
							Jumpflix moderators review this privately. Approval links your public member profile
							here.
						</p>
						<button
							class="rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground"
							name="command"
							value="submit">Submit claim</button
						>
					</form>
				</details>
			{:else}
				<button class="claim-link" onclick={() => (signInOpen = true)}
					>Sign in to claim these credits</button
				>
			{/if}
		{/if}
	</div>
{/if}

{#if signInOpen}
	{#await import('$lib/components/AuthDialog.svelte') then module}
		<module.default bind:open={signInOpen} />
	{:catch}
		<p role="alert">Unable to load sign in. Please reload and try again.</p>
	{/await}
{/if}

<style>
	.claim-link {
		color: var(--muted-foreground);
		cursor: pointer;
		min-height: 2rem;
	}
	.claim-link:hover {
		color: var(--foreground);
		text-decoration: underline;
	}
</style>
