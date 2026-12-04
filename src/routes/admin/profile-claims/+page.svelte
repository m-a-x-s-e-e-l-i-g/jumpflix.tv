<script lang="ts">
	import { enhance } from '$app/forms';
	import { localizeHref } from '$lib/paraglide/runtime';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const path = $derived(localizeHref('/admin/profile-claims'));
	const action = $derived(`?/review&status=${data.status}&page=${data.page}`);
</script>

<svelte:head>
	<title>Profile claims · JUMPFLIX</title>
</svelte:head>

<main class="mx-auto grid max-w-4xl gap-5 px-4 pt-20 pb-12">
	<h1 class="jf-display text-4xl">Profile claims</h1>
	<nav class="flex flex-wrap gap-3 text-sm" aria-label="Claim status">
		<a
			class="rounded-md border border-border px-3 py-2 hover:bg-muted"
			aria-current={data.status === 'pending' ? 'page' : undefined}
			href={path}>Pending review</a
		>
		<a
			class="rounded-md border border-border px-3 py-2 hover:bg-muted"
			aria-current={data.status === 'suggested' ? 'page' : undefined}
			href={`${path}?status=suggested`}>Suggested matches</a
		>
		<a
			class="rounded-md border border-border px-3 py-2 hover:bg-muted"
			aria-current={data.status === 'approved' ? 'page' : undefined}
			href={`${path}?status=approved`}>Approved links</a
		>
	</nav>
	{#if form?.message}<p role="status">{form.message}</p>{/if}
	{#if data.status === 'suggested'}
		<p class="text-sm text-muted-foreground">
			{data.totalMatches}
			{data.totalMatches === 1 ? 'suggested match' : 'suggested matches'}. Approving a match links
			the credits to the member’s public profile.
		</p>
		<ul class="grid gap-3">
			{#each data.matches as { person, userId, displayName, email, reasons } (`${userId}:${person.slug}`)}
				<li class="grid gap-3 rounded-lg border border-border bg-card p-4">
					<div class="grid gap-2 sm:grid-cols-2">
						<div class="min-w-0">
							<p class="text-sm text-muted-foreground">Member</p>
							<a
								class="font-semibold break-words hover:underline"
								href={localizeHref(`/profile/${userId}`)}>{displayName}</a
							>
							<p class="text-sm break-words text-muted-foreground">
								{email ?? 'Email unavailable'}
							</p>
						</div>
						<div class="min-w-0">
							<p class="text-sm text-muted-foreground">
								{person.roles.creator && person.roles.athlete
									? 'Creator and athlete'
									: person.roles.creator
										? 'Creator'
										: 'Athlete'}
							</p>
							<a
								class="font-semibold break-words hover:underline"
								href={localizeHref(`/people/${person.slug}`)}>{person.name}</a
							>
						</div>
					</div>
					<p class="text-sm break-words">{reasons.join(' · ')}</p>
					<form
						class="flex flex-wrap gap-2 text-sm"
						method="POST"
						action={`?/match&status=suggested&page=${data.page}`}
						use:enhance
					>
						<input type="hidden" name="user_id" value={userId} />
						<input type="hidden" name="person_slug" value={person.slug} />
						<button
							class="cursor-pointer rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground"
							name="decision"
							value="approve">Approve match</button
						>
						<button
							class="cursor-pointer rounded-md border border-border px-3 py-2 hover:bg-muted"
							name="decision"
							value="reject">Decline match</button
						>
					</form>
				</li>
			{/each}
		</ul>
	{:else}
		<ul class="grid gap-3">
			{#each data.claims as claim (claim.id)}
				<li class="grid gap-3 rounded-lg border border-border bg-card p-4">
					<h2 class="text-xl font-semibold">
						<a class="hover:underline" href={localizeHref(`/people/${claim.person_slug}`)}
							>{claim.person_name}</a
						>
					</h2>
					<a
						class="w-fit text-sm text-muted-foreground underline"
						href={localizeHref(`/profile/${claim.user_id}`)}>View requesting member</a
					>
					<p class="text-sm break-words text-muted-foreground">
						{claim.email ?? 'Email unavailable'}
					</p>
					<p class="text-sm break-words whitespace-pre-wrap">{claim.evidence}</p>
					<form class="flex flex-wrap gap-2 text-sm" method="POST" {action} use:enhance>
						<input type="hidden" name="id" value={claim.id} />
						{#if data.status === 'pending'}
							<button
								class="cursor-pointer rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground"
								name="decision"
								value="approve">Approve claim</button
							>
							<button
								class="cursor-pointer rounded-md border border-border px-3 py-2 hover:bg-muted"
								name="decision"
								value="reject">Decline claim</button
							>
						{:else}
							<button
								class="cursor-pointer rounded-md border border-border px-3 py-2 hover:bg-muted"
								name="decision"
								value="revoke">Revoke verified link</button
							>
						{/if}
					</form>
				</li>
			{:else}
				<li class="text-muted-foreground">
					{data.status === 'pending'
						? 'No claims waiting for review.'
						: 'No approved links on this page.'}
				</li>
			{/each}
		</ul>
	{/if}
	{#if data.page > 1 || data.hasMore}
		<nav class="flex gap-4 text-sm" aria-label="Claim pages">
			{#if data.page > 1}<a
					class="underline"
					href={`${path}?status=${data.status}&page=${data.page - 1}`}>Previous</a
				>{/if}
			{#if data.hasMore}<a
					class="underline"
					href={`${path}?status=${data.status}&page=${data.page + 1}`}>Next</a
				>{/if}
		</nav>
	{/if}
</main>
