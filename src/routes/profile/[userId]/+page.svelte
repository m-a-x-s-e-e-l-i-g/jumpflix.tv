<script lang="ts">
	import { enhance } from '$app/forms';
	import * as env from '$app/env/public';
	import { getLocale, localizeHref } from '$lib/paraglide/runtime';
	import { serializeJsonLd } from '$lib/seo';
	import { personCreditSummary } from '$lib/tv/person-credits';
	import { getUrlForItem } from '$lib/tv/slug';
	import { responsivePoster } from '$lib/tv/poster-variants';
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import Instagram from '@lucide/svelte/icons/instagram';
	import Youtube from '@lucide/svelte/icons/youtube';
	import Check from '@lucide/svelte/icons/check';
	import Star from '@lucide/svelte/icons/star';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import ChartNoAxesColumn from '@lucide/svelte/icons/chart-no-axes-column';
	import Film from '@lucide/svelte/icons/film';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
	import X from '@lucide/svelte/icons/x';
	import ProfileCredits from '$lib/components/ProfileCredits.svelte';
	import ProfileFavouritesShare from '$lib/components/ProfileFavouritesShare.svelte';
	import XPopMark from '$lib/components/XPopMark.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const slots = [1, 2, 3, 4];
	const number = new Intl.NumberFormat(getLocale());
	const profileHref = $derived(localizeHref(`/profile/${data.profileKey}`));
	const statsHref = $derived(localizeHref(`/profile/${data.profileKey}/stats`));
	const filmSearch = $derived(data.query ? `&q=${encodeURIComponent(data.query)}` : '');
	const verifiedRoles = $derived(
		[
			data.credits?.roles?.athlete ? 'Athlete' : '',
			data.credits?.roles?.creator ? 'Creator' : ''
		].filter(Boolean)
	);
	const title = $derived(
		[data.credits?.name ?? data.displayName, verifiedRoles.join(' & '), 'JUMPFLIX']
			.filter(Boolean)
			.join(' · ')
	);
	const origin = (env.PUBLIC_SITE_URL || 'https://www.jumpflix.tv').replace(/\/$/, '');
	const seo = $derived.by(() => {
		if (!data.credits) return null;
		const { name, roles } = data.credits;
		const url = `${origin}/profile/${data.profileKey}`;
		const description =
			data.details.bio ||
			(roles && (roles.creator || roles.athlete)
				? personCreditSummary(name, roles.creator, roles.athlete)
				: `Explore ${name}’s verified profile on JUMPFLIX.`);
		return {
			url,
			description,
			image: `${origin}/images/jumpflix.webp`,
			jsonLd: serializeJsonLd({
				'@context': 'https://schema.org',
				'@type': 'ProfilePage',
				url,
				mainEntity: {
					'@type': 'Person',
					'@id': `${url}#person`,
					name,
					alternateName: data.displayName === name ? undefined : data.displayName,
					description: data.details.bio || undefined
				}
			})
		};
	});
	const verifiedLabel = $derived(
		verifiedRoles.length ? `Verified ${verifiedRoles.join(' and ').toLowerCase()}` : ''
	);
	const instagramHandles = $derived([
		...new Set([data.details.instagram, ...(data.credits?.instagramHandles ?? [])].filter(Boolean))
	]);
	const draft = $derived(form?.draft ?? data.details);
	const metrics = $derived([
		{ label: 'Watched', icon: Check, value: number.format(data.stats.watched) },
		{ label: 'Ratings', icon: Star, value: number.format(data.stats.ratings) },
		{ label: 'Reviews', icon: MessageSquare, value: number.format(data.stats.reviews) },
		{
			label: 'Avg. rating',
			icon: ChartNoAxesColumn,
			value: data.stats.ratings ? number.format(data.stats.average) : '—'
		}
	]);

	type Title = PageProps['data']['titles'][number];
</script>

<svelte:head>
	<title>{title}</title>
	{#if seo}
		<meta name="description" content={seo.description} />
		<link rel="canonical" href={seo.url} />
		<meta property="og:title" content={title} />
		<meta property="og:description" content={seo.description} />
		<meta property="og:url" content={seo.url} />
		<meta property="og:image" content={seo.image} />
		{@html `<script type="application/ld+json">${seo.jsonLd}</script>`}
	{/if}
</svelte:head>

{#snippet artwork(media: Pick<Title, 'thumbnail'>)}
	<div class="artwork">
		{#if media.thumbnail}
			<img
				src={media.thumbnail}
				{...responsivePoster(media.thumbnail, 'auto, 200px')}
				alt=""
				loading="lazy"
				decoding="async"
			/>
		{:else}
			<Film class="size-7 text-muted-foreground" aria-hidden="true" />
		{/if}
	</div>
{/snippet}

<div class="member-page">
	<main class="member-shell" id="member-profile">
		<header>
			<div class="stats-row">
				<dl class="member-stats" aria-label="Viewing stats">
					<div>
						<dt aria-label="XPop"><XPopMark /></dt>
						<dd>{data.stats.xPop === null ? '—' : number.format(data.stats.xPop)}</dd>
					</div>
					{#each metrics as metric (metric.label)}
						<div>
							<dt><metric.icon size={14} aria-hidden="true" />{metric.label}</dt>
							<dd>{metric.value}</dd>
						</div>
					{/each}
				</dl>
				<a class="stats-link" href={statsHref}
					>Full stats <ArrowUpRight size={15} aria-hidden="true" /></a
				>
			</div>
			<div class="masthead">
				<div class="min-w-0">
					{#if verifiedLabel}<p class="identity-label">{verifiedLabel}</p>{/if}
					<h1 class="jf-display">
						{data.displayName}
						{#if verifiedLabel}
							<a href="#credits" class="verified" aria-label={verifiedLabel} title={verifiedLabel}>
								<BadgeCheck class="size-[0.45em] min-h-6 min-w-6" aria-hidden="true" />
							</a>
						{/if}
					</h1>
					{#if data.details.bio}<p class="biography">{data.details.bio}</p>{/if}
					{#if instagramHandles.length || data.details.youtube}
						<div class="socials">
							{#each instagramHandles as handle (handle)}
								<a
									href={`https://instagram.com/${handle}`}
									target="_blank"
									rel="noopener noreferrer"
									aria-label={`Instagram @${handle}`}
								>
									<Instagram size={16} aria-hidden="true" /> @{handle}
								</a>
							{/each}
							{#if data.details.youtube}
								<a href={data.details.youtube} target="_blank" rel="noopener noreferrer"
									><Youtube size={18} aria-hidden="true" /> YouTube channel</a
								>
							{/if}
						</div>
					{/if}
				</div>
				<nav aria-label="On this profile" class="profile-nav">
					{#if data.credits || data.isOwner}<a href="#credits">Credits</a>{/if}
					<a href="#favourites-title">Favourites</a>
					<a href="#lists-title">Lists</a>
				</nav>
			</div>
			{#if data.isOwner}
				<details class="profile-editor" open={!!form?.draft}>
					<summary>Edit profile</summary>
					<form method="POST" action={`?/details${filmSearch}`} use:enhance>
						<label class="bio-field"
							>Biography <textarea name="bio" rows="3" maxlength="400" value={draft.bio}
							></textarea></label
						>
						<label
							>Instagram handle <input
								name="instagram"
								value={form?.draft?.instagram ?? instagramHandles[0] ?? ''}
								maxlength="31"
								placeholder="@handle"
							/></label
						>
						<input type="hidden" name="previous_instagram" value={instagramHandles[0] ?? ''} />
						<label
							>YouTube channel <input
								name="youtube"
								value={draft.youtube}
								maxlength="200"
								placeholder="Channel URL or @handle"
							/></label
						>
						{#if !data.details.instagram && data.credits?.instagramHandles.length}
							<p class="text-sm text-muted-foreground">
								Instagram linked from the credits for {data.credits.name}.
							</p>
						{/if}
						<p class="text-sm text-muted-foreground">
							These details appear on your public profile.
						</p>
						<button class="member-button primary">Save profile</button>
					</form>
				</details>
			{/if}
		</header>

		{#if form?.message}<p class="feedback" role="status">{form.message}</p>{/if}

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

		<section class="profile-section" aria-labelledby="favourites-title">
			<div class="section-heading">
				<h2 id="favourites-title">Top favourites</h2>
				{#if data.isOwner}
					<div class="flex flex-wrap gap-2">
						{#if data.favorites.length}
							<ProfileFavouritesShare displayName={data.displayName} favourites={data.favorites} />
						{/if}
						<a class="member-button" href="#film-picker">Add a title</a>
					</div>
				{/if}
			</div>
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
										{#if media.detail}<small class="text-muted-foreground">{media.detail}</small
											>{/if}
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
								<form
									class="list-settings"
									method="POST"
									action={`?/list${filmSearch}`}
									use:enhance
								>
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
</div>

<style>
	.member-page {
		background: linear-gradient(
			160deg,
			oklch(0.21 0.045 18) 0,
			oklch(0.16 0.013 20) 36rem,
			oklch(0.145 0.01 20) 65rem
		);
		color: var(--foreground);
	}
	.member-shell {
		width: min(calc(100% - clamp(2rem, 8vw, 8rem)), 74rem);
		margin-inline: auto;
		padding-block: 5.5rem 5rem;
	}
	.stats-row,
	.masthead,
	.socials,
	.profile-nav {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
	}
	.stats-row,
	.masthead {
		justify-content: space-between;
	}
	.stats-link,
	.socials a {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 2.5rem;
		font-size: 0.875rem;
	}
	.stats-link:hover,
	.profile-nav a:hover,
	.socials a:hover {
		text-decoration: underline;
	}
	.masthead {
		padding-block: clamp(1.75rem, 4vw, 3.5rem) 1rem;
		align-items: end;
		gap: 1rem 2rem;
	}
	.identity-label {
		color: oklch(0.8 0.09 25);
		text-transform: uppercase;
		font-size: 0.72rem;
		font-weight: 650;
		letter-spacing: 0.16em;
		margin-bottom: 0.5rem;
	}
	h1 {
		font-size: clamp(2.6rem, 6.5vw, 5.25rem);
		line-height: 1.08;
		overflow-wrap: anywhere;
	}
	.verified {
		display: inline-flex;
		vertical-align: middle;
		color: oklch(0.76 0.13 27);
	}
	.biography {
		margin-top: 1rem;
		max-width: 62ch;
		white-space: pre-line;
		overflow-wrap: anywhere;
		color: var(--jf-ink-muted);
		line-height: 1.65;
	}
	.socials {
		margin-top: 0.45rem;
	}
	.profile-nav {
		gap: 1.1rem;
	}
	.profile-nav a {
		padding-block: 0.65rem;
		font-size: 0.875rem;
	}
	h2,
	.member-shell :global(#credits-title) {
		font-family: 'Merriweather', Georgia, serif;
		font-size: clamp(1.7rem, 3vw, 2.5rem);
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.035em;
	}
	h3 {
		font-size: 1.15rem;
		font-weight: 650;
		overflow-wrap: anywhere;
	}
	.member-stats {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.member-stats div {
		display: flex;
		align-items: baseline;
		gap: 0.55rem;
		border: 1px solid color-mix(in oklch, var(--foreground) 20%, transparent);
		border-radius: 2rem;
		padding: 0.35rem 0.8rem;
		background: oklch(0.16 0.012 20);
	}
	.member-stats dt {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--jf-ink-muted);
		font-size: 0.8rem;
	}
	.member-stats dd {
		font-weight: 650;
		font-variant-numeric: tabular-nums;
	}
	.profile-editor {
		width: fit-content;
		max-width: 100%;
	}
	.profile-editor[open] {
		width: min(100%, 42rem);
	}
	.profile-editor form {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1rem;
		padding-block: 0.75rem;
	}
	.profile-editor label {
		display: grid;
		gap: 0.35rem;
		font-size: 0.875rem;
	}
	.bio-field,
	.profile-editor form p {
		grid-column: 1 / -1;
	}
	.profile-editor button {
		justify-self: start;
	}
	.profile-editor textarea {
		resize: vertical;
	}
	.profile-section,
	.member-shell :global(#credits) {
		display: grid;
		gap: 1.25rem;
		margin-top: clamp(1.5rem, 3.5vw, 3rem);
		padding-top: clamp(1.25rem, 2.5vw, 2rem);
		border-top: 1px solid var(--jf-frame);
		scroll-margin-top: 5rem;
	}
	h2[id] {
		scroll-margin-top: 5rem;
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
	textarea,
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
	textarea,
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
		.member-stats {
			display: grid;
			grid-template-columns: repeat(2, auto);
		}
		.member-stats div {
			justify-content: space-between;
		}
		.profile-editor form {
			grid-template-columns: 1fr;
		}
		.favourite-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
