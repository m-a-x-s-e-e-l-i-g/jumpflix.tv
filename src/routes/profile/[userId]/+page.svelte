<script lang="ts">
	import { enhance } from '$app/forms';
	import { getLocale, localizeHref } from '$lib/paraglide/runtime';
	import { getUrlForItem } from '$lib/tv/slug';
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import Film from '@lucide/svelte/icons/film';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
	import X from '@lucide/svelte/icons/x';
	import ProfileCredits from '$lib/components/ProfileCredits.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const slots = [1, 2, 3, 4];
	const number = new Intl.NumberFormat(getLocale());
	const profileHref = $derived(localizeHref(`/profile/${data.userId}`));
	const statsHref = $derived(localizeHref(`/stats/${data.userId}`));
	const filmSearch = $derived(data.query ? `&q=${encodeURIComponent(data.query)}` : '');
	const initials = $derived(
		data.displayName
			.split(/\s+/)
			.slice(0, 2)
			.map((part) => Array.from(part)[0])
			.join('')
			.toUpperCase()
	);
	const metrics = $derived([
		{ label: 'Watched', value: number.format(data.stats.watched) },
		{ label: 'Ratings', value: number.format(data.stats.ratings) },
		{ label: 'Reviews', value: number.format(data.stats.reviews) },
		{ label: 'Avg. rating', value: data.stats.ratings ? number.format(data.stats.average) : '—' }
	]);

	type Title = PageProps['data']['titles'][number];
</script>

<svelte:head>
	<title>{data.displayName} · Profile · JUMPFLIX</title>
</svelte:head>

{#snippet artwork(media: Pick<Title, 'thumbnail'>)}
	<div class="artwork">
		{#if media.thumbnail}
			<img src={media.thumbnail} alt="" loading="lazy" decoding="async" />
		{:else}
			<Film class="size-7 text-muted-foreground" aria-hidden="true" />
		{/if}
	</div>
{/snippet}

<main class="member-shell" id="member-profile">
	<header class="member-header">
		<div class="identity">
			<span class="monogram" aria-hidden="true">{initials}</span>
			<div class="min-w-0">
				<p class="text-sm text-muted-foreground">Jumpflix member</p>
				<h1 class="jf-display">
					{data.displayName}
					{#if data.credits}
						<a
							href="#credits"
							class="inline-flex align-middle text-primary"
							aria-label="Verified Jumpflix credits"
							title="Verified Jumpflix credits"
						>
							<BadgeCheck class="size-[0.55em] min-h-6 min-w-6" aria-hidden="true" />
						</a>
					{/if}
				</h1>
			</div>
		</div>
		<div class="flex flex-wrap gap-2">
			{#if data.isOwner}
				<a class="member-button primary" href="#film-picker">Add a title</a>
			{/if}
			<a class="member-button" href={statsHref}
				>Full stats <ArrowUpRight class="size-4" aria-hidden="true" /></a
			>
		</div>
		<dl class="member-stats">
			{#each metrics as metric (metric.label)}
				<div>
					<dt>{metric.label}</dt>
					<dd>{metric.value}</dd>
				</div>
			{/each}
		</dl>
	</header>

	{#if form?.message}
		<p class="feedback" role="status">{form.message}</p>
	{/if}

	<section class="profile-section" aria-labelledby="favourites-title">
		<h2 id="favourites-title">Top favourites</h2>
		{#if data.favorites.length || data.isOwner}
			<ol class="favourite-grid">
				{#each slots as slot (slot)}
					{@const media = data.favorites.find((favorite) => favorite.slot === slot)?.card}
					{#if media || data.isOwner}
						<li class="film-tile">
							{#if media}
								<a class="tile-link" href={localizeHref(media.href)}>
									{@render artwork(media)}
									<span class="film-name">{media.title}</span>
									{#if media.detail}<small class="text-muted-foreground">{media.detail}</small>{/if}
								</a>
								{#if data.isOwner}
									<form method="POST" action={`?/remove${filmSearch}`} use:enhance>
										<input type="hidden" name="slot" value={slot} />
										<input
											type="hidden"
											name={media.type === 'episode' ? 'episode_id' : 'media_id'}
											value={media.id}
										/>
										<button
											class="remove-title"
											aria-label={`Remove ${media.title} from favourites`}
											><X class="size-4" /></button
										>
									</form>
								{/if}
							{:else}
								<a class="film-placeholder" href="#film-picker">
									<span>Add a favourite</span>
								</a>
							{/if}
							<span class="rank" aria-label={`Rank ${slot}`}>{slot}</span>
						</li>
					{/if}
				{/each}
			</ol>
		{:else}
			<p class="empty-state">No favourites yet.</p>
		{/if}
	</section>

	<section class="profile-section" aria-labelledby="lists-title">
		<div class="section-heading">
			<h2 id="lists-title">Lists</h2>
			{#if data.isOwner}
				<details class="section-details">
					<summary>New list</summary>
					<form class="list-settings" method="POST" action={`?/list${filmSearch}`} use:enhance>
						<input type="hidden" name="command" value="create" />
						<label
							>List name <input
								name="title"
								maxlength="80"
								required
								placeholder="Street films, old-school edits…"
							/></label
						>
						<label
							>Visibility
							<select name="visibility"
								><option value="public">Public profile</option><option value="private"
									>Only me</option
								></select
							>
						</label>
						<button class="member-button primary">Create list</button>
					</form>
				</details>
			{/if}
		</div>

		{#each data.lists as list (list.id)}
			<article class="film-list" id={`list-${list.id}`}>
				<div class="section-heading">
					<div class="min-w-0">
						<h3>{list.title}</h3>
						<p class="text-sm text-muted-foreground">
							{list.items.length}
							{list.items.length === 1 ? 'title' : 'titles'}{data.isOwner && !list.is_public
								? ' · Only you'
								: ''}
						</p>
					</div>
					{#if data.isOwner}
						<details class="section-details">
							<summary aria-label={`Edit list ${list.title}`}>Edit</summary>
							<form class="list-settings" method="POST" action={`?/list${filmSearch}`} use:enhance>
								<input type="hidden" name="list_id" value={list.id} />
								<label
									>List name <input
										name="title"
										maxlength="80"
										required
										value={list.title}
									/></label
								>
								<label
									>Visibility
									<select name="visibility" value={list.is_public ? 'public' : 'private'}
										><option value="public">Public profile</option><option value="private"
											>Only me</option
										></select
									>
								</label>
								<button class="member-button" name="command" value="edit">Save list</button>
							</form>
							<details class="delete-settings">
								<summary>Delete list</summary>
								<form method="POST" action={`?/list${filmSearch}`} use:enhance>
									<input type="hidden" name="list_id" value={list.id} />
									<button class="member-button" name="command" value="delete"
										>Delete “{list.title}”</button
									>
								</form>
							</details>
						</details>
					{/if}
				</div>
				{#if list.items.length}
					<ul class="list-grid">
						{#each list.items as { media_id, media } (media_id)}
							{#if media}
								<li class="film-tile">
									<a class="tile-link" href={localizeHref(getUrlForItem(media))}>
										{@render artwork(media)}
										<span class="film-name">{media.title}</span>
									</a>
									{#if data.isOwner}
										<form method="POST" action={`?/remove${filmSearch}`} use:enhance>
											<input type="hidden" name="list_id" value={list.id} />
											<input type="hidden" name="media_id" value={media_id} />
											<button
												class="remove-title"
												aria-label={`Remove ${media.title} from ${list.title}`}
												><X class="size-4" /></button
											>
										</form>
									{/if}
								</li>
							{/if}
						{/each}
					</ul>
				{:else}
					<p class="empty-state">
						This list is empty.{#if data.isOwner}
							<a href="#film-picker">Find a title</a>{/if}
					</p>
				{/if}
			</article>
		{:else}
			<p class="empty-state">
				{data.isOwner
					? 'Create a list to collect and share films or series.'
					: 'No public lists yet.'}
			</p>
		{/each}
	</section>

	{#if data.credits}
		<ProfileCredits credits={data.credits}>
			{#if data.isOwner}
				<details id="claim-profile" class="delete-settings">
					<summary>Unlink credits</summary>
					<form method="POST" action={`?/unlink${filmSearch}#credits`} use:enhance>
						<input type="hidden" name="person_slug" value={data.credits.slug} />
						<button class="member-button">Unlink {data.credits.name}</button>
					</form>
				</details>
			{/if}
		</ProfileCredits>
	{:else if data.claims.length || data.isOwner}
		<section class="profile-section" id="credits" aria-labelledby="credits-title">
			<h2 id="credits-title">Creator & athlete credits</h2>
			{#if data.claims.length}
				<ul class="credit-list">
					{#each data.claims as claim (claim.person_slug)}
						<li>
							<a href={localizeHref(`/people/${claim.person_slug}`)}>
								{claim.person_name}
								<ArrowUpRight class="size-4" aria-hidden="true" />
							</a>
							<span>{claim.status === 'pending' ? 'Under review' : 'Claim declined'}</span>
						</li>
					{/each}
				</ul>
			{/if}
			{#if data.canClaimCredits}
				<p class="empty-state">Find your credited name to request a link to this profile.</p>
				<form class="search-form" method="GET" action={`${profileHref}#credits`}>
					<label class="sr-only" for="person-search">Creator or athlete name</label>
					<input
						id="person-search"
						type="search"
						name="person"
						value={data.personQuery}
						maxlength="100"
						required
						placeholder="Creator or athlete name"
					/>
					<button class="member-button">Find credits</button>
				</form>
				{#if data.personQuery}
					<ul class="credit-list">
						{#each data.people as [slug, name] (slug)}
							<li>
								<a href={`${localizeHref(`/people/${slug}`)}#claim-profile`}
									>{name}<ArrowUpRight class="size-4" aria-hidden="true" /></a
								>
							</li>
						{:else}
							<li>No matching credits found.</li>
						{/each}
					</ul>
				{/if}
			{/if}
		</section>
	{/if}

	{#if data.isOwner}
		<section class="profile-section" id="film-picker" aria-labelledby="film-picker-title">
			<h2 id="film-picker-title">Add to favourites or a list</h2>
			<form class="search-form" method="GET" action={`${profileHref}#film-picker`}>
				<label class="sr-only" for="film-search">Search films, series and episodes</label>
				<input
					id="film-search"
					type="search"
					name="q"
					value={data.query}
					maxlength="100"
					required
					placeholder="Search films, series and episodes"
				/>
				<button class="member-button primary">Search catalog</button>
			</form>
			{#if data.query}
				<ul class="search-results">
					{#each data.titles as media (`${media.type}:${media.id}`)}
						<li>
							<a class="result-title" href={localizeHref(media.href)}>
								{@render artwork(media)}
								<span>{media.title}<small>{media.detail}</small></span>
							</a>
							{#if media.type !== 'series' || data.lists.length}
								<form
									class="pick-form"
									method="POST"
									action={`?/pick${filmSearch}#film-picker`}
									use:enhance
								>
									<input
										type="hidden"
										name={media.type === 'episode' ? 'episode_id' : 'media_id'}
										value={media.id}
									/>
									<select name="destination" required aria-label={`Where to save ${media.title}`}>
										<option value="" disabled selected>Choose where to add</option>
										{#if media.type !== 'series'}
											<optgroup label="Top favourites">
												{#each slots as slot (slot)}
													{@const current = data.favorites.find(
														(favorite) => favorite.slot === slot
													)?.card}
													<option value={slot}
														>{current
															? `Replace #${slot}: ${current.title}`
															: `Favourite #${slot}`}</option
													>
												{/each}
											</optgroup>
										{/if}
										{#if media.type !== 'episode' && data.lists.length}
											<optgroup label="Your lists">
												{#each data.lists as list (list.id)}
													<option value={list.id}
														>{list.title}{list.is_public ? '' : ' (only you)'}</option
													>
												{/each}
											</optgroup>
										{/if}
									</select>
									<button class="member-button" aria-label={`Add ${media.title}`}>Add</button>
								</form>
							{:else}
								<span class="text-sm text-muted-foreground">Create a list to add a series.</span>
							{/if}
						</li>
					{:else}
						<li>No titles match “{data.query}”.</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</main>

<style>
	.member-shell {
		width: min(100% - 2rem, 72rem);
		margin-inline: auto;
		padding-block: 5.5rem 4rem;
	}
	.member-header {
		display: flex;
		align-items: end;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 1.5rem;
	}
	.identity {
		display: flex;
		align-items: center;
		gap: clamp(0.85rem, 3vw, 1.5rem);
		min-width: 0;
	}
	.monogram {
		display: grid;
		place-items: center;
		flex: none;
		width: clamp(3rem, 11vw, 5rem);
		aspect-ratio: 1;
		background: color-mix(in oklch, var(--primary) 17%, var(--background));
		color: var(--foreground);
		border: 1px solid color-mix(in oklch, var(--primary) 46%, var(--border));
		border-radius: 0.75rem;
		font-size: clamp(1rem, 3vw, 1.75rem);
		font-weight: 700;
	}
	h1 {
		font-size: clamp(2rem, 6vw, 4.5rem);
		line-height: 1.05;
		overflow-wrap: anywhere;
	}
	h2 {
		font-size: clamp(1.35rem, 3vw, 1.85rem);
		font-weight: 650;
		letter-spacing: -0.025em;
	}
	h3 {
		font-size: 1.15rem;
		font-weight: 650;
		overflow-wrap: anywhere;
	}
	.member-stats {
		width: 100%;
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.75rem;
		border-block: 1px solid var(--border);
		padding-block: 0.9rem;
	}
	.member-stats div {
		display: flex;
		flex-direction: column-reverse;
		gap: 0.15rem;
	}
	.member-stats dt {
		color: var(--muted-foreground);
		font-size: 0.82rem;
	}
	.member-stats dd {
		font-size: clamp(1.3rem, 4vw, 2rem);
		font-weight: 650;
		line-height: 1.1;
		font-variant-numeric: tabular-nums;
	}
	.profile-section {
		display: grid;
		gap: 0.85rem;
		margin-top: clamp(2rem, 5vw, 3rem);
		scroll-margin-top: 1rem;
	}
	.section-heading {
		display: flex;
		align-items: start;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.6rem 1rem;
	}
	.member-button,
	input,
	select {
		min-height: 2.6rem;
		border: 1px solid var(--border);
		border-radius: 0.45rem;
	}
	.member-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		padding: 0.45rem 0.8rem;
		font-size: 0.875rem;
		font-weight: 600;
		cursor: pointer;
		background: var(--background);
	}
	.member-button:hover,
	.member-button:focus-visible {
		background: var(--muted);
	}
	.primary {
		background: var(--primary);
		color: var(--primary-foreground);
		border-color: var(--primary);
	}
	.primary:hover,
	.primary:focus-visible {
		background: color-mix(in oklch, var(--primary) 84%, var(--background));
	}
	input,
	select {
		background: var(--background);
		padding: 0.45rem 0.65rem;
		min-width: 0;
		max-width: 100%;
	}
	.favourite-grid,
	.list-grid {
		display: grid;
		gap: clamp(0.65rem, 2vw, 1rem);
	}
	.favourite-grid {
		--artwork-ratio: 2 / 3;
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
	.list-grid {
		grid-template-columns: repeat(auto-fill, minmax(min(9.5rem, 44%), 1fr));
	}
	.film-tile {
		position: relative;
		min-width: 0;
	}
	.tile-link {
		display: grid;
		gap: 0.4rem;
	}
	.tile-link:hover .film-name,
	.credit-list a:hover,
	.empty-state a:hover {
		text-decoration: underline;
	}
	.artwork,
	.film-placeholder {
		display: grid;
		place-items: center;
		aspect-ratio: var(--artwork-ratio, 16 / 9);
		overflow: hidden;
		border-radius: 0.55rem;
		background: var(--muted);
	}
	.artwork img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.film-name {
		font-size: 0.875rem;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.film-placeholder {
		border: 1px dashed var(--border);
		background: transparent;
		padding: 0.5rem;
		text-align: center;
		font-size: 0.85rem;
		color: var(--muted-foreground);
	}
	.film-placeholder:hover {
		background: var(--muted);
		color: var(--foreground);
	}
	.rank,
	.remove-title {
		position: absolute;
		top: 0.4rem;
		display: grid;
		place-items: center;
		background: var(--background);
		border: 1px solid var(--border);
		border-radius: 0.35rem;
	}
	.rank {
		left: 0.4rem;
		width: 1.6rem;
		height: 1.6rem;
		font-size: 0.8rem;
		font-weight: 700;
		pointer-events: none;
	}
	.remove-title {
		right: 0.4rem;
		width: 2.25rem;
		height: 2.25rem;
		cursor: pointer;
	}
	.remove-title:hover {
		background: var(--muted);
	}
	.film-list {
		display: grid;
		gap: 0.75rem;
		padding-block: 1.1rem;
		border-top: 1px solid var(--border);
	}
	.section-details {
		max-width: 100%;
	}
	.section-details[open] {
		width: 100%;
	}
	summary {
		cursor: pointer;
		padding: 0.4rem 0;
		font-size: 0.875rem;
		font-weight: 600;
	}
	.list-settings,
	.search-form,
	.pick-form {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 0.65rem;
	}
	.list-settings label {
		display: grid;
		gap: 0.3rem;
		font-size: 0.85rem;
	}
	.list-settings label:first-of-type,
	.search-form input {
		flex: 1 1 14rem;
	}
	.delete-settings {
		margin-top: 0.6rem;
	}
	.empty-state {
		color: var(--muted-foreground);
		font-size: 0.95rem;
	}
	.empty-state a {
		color: var(--foreground);
	}
	.feedback {
		margin-top: 1rem;
		padding: 0.7rem 0.85rem;
		border: 1px solid var(--border);
		border-radius: 0.45rem;
		background: var(--muted);
	}
	.credit-list {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.25rem;
	}
	.credit-list li {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.45rem;
	}
	.credit-list a {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.45rem 0;
		font-weight: 600;
	}
	.credit-list li > span {
		color: var(--muted-foreground);
		font-size: 0.85rem;
	}
	.search-results li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.65rem;
		border-top: 1px solid var(--border);
		padding-block: 0.65rem;
	}
	.result-title {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		font-weight: 600;
	}
	.result-title .artwork {
		width: 4.5rem;
		flex: none;
	}
	.result-title small {
		display: block;
		color: var(--muted-foreground);
		font-weight: 400;
	}
	.pick-form {
		min-width: 0;
		flex-wrap: nowrap;
	}
	.pick-form select {
		width: min(15rem, 63vw);
	}
	@media (max-width: 42rem) {
		.favourite-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
