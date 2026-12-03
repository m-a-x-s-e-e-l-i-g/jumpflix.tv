<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { onMount } from 'svelte';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { supabase } from '$lib/supabaseClient';

	let {
		userId,
		mediaId,
		mediaType,
		episode
	}: {
		userId: string;
		mediaId: number;
		mediaType: 'movie' | 'series';
		episode: { season: number; number: number } | null;
	} = $props();

	const slots = [1, 2, 3, 4];
	const canFavourite = $derived(mediaType === 'movie' || episode !== null);
	const profileHref = $derived(localizeHref(`/profile/${userId}`));
	let lists = $state<{ id: string; title: string; is_public: boolean }[]>([]);
	let favorites = $state<Record<number, string>>({});
	let episodeId = $state<number | null>(null);
	let loading = $state(true);
	let loadError = $state('');
	let saving = $state(false);
	let destination = $state('');
	let message = $state('');
	let failed = $state(false);

	async function loadOptions() {
		loading = true;
		loadError = '';
		try {
			const [listResult, favoriteResult, episodeResult] = await Promise.all([
				episode
					? null
					: supabase
							.from('profile_lists')
							.select('id, title, is_public')
							.eq('user_id', userId)
							.order('created_at'),
				canFavourite
					? supabase
							.from('profile_favorites')
							.select(
								'slot, media:media_items(title), episode:series_episodes(title, episode_number)'
							)
							.eq('user_id', userId)
					: null,
				episode
					? supabase
							.from('series_episodes')
							.select('id, season:series_seasons!inner(series_id, season_number)')
							.eq('season.series_id', mediaId)
							.eq('season.season_number', episode.season)
							.eq('episode_number', episode.number)
							.maybeSingle()
					: null
			]);
			if (listResult?.error || favoriteResult?.error || episodeResult?.error) {
				loadError = 'Could not load your save options.';
				return;
			}
			if (episode && !episodeResult?.data) {
				loadError = 'This episode is unavailable to save.';
				return;
			}
			lists = listResult?.data ?? [];
			episodeId = episodeResult?.data?.id ?? null;
			favorites = Object.fromEntries(
				(favoriteResult?.data ?? []).map(({ slot, media, episode: saved }) => [
					slot,
					media?.title ?? (saved ? saved.title || `Episode ${saved.episode_number}` : '')
				])
			);
		} catch {
			loadError = 'Could not load your save options.';
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void loadOptions();
	});

	const save: SubmitFunction<{ message: string }, { message: string }> = ({ cancel, formData }) => {
		if (saving) {
			cancel();
			return;
		}
		saving = true;
		message = '';
		return async ({ result }) => {
			try {
				failed = result.type !== 'success';
				message =
					result.type === 'success'
						? (result.data?.message ?? 'Saved.')
						: result.type === 'failure'
							? (result.data?.message ?? 'Could not save this title.')
							: 'Could not save this title. Try again.';
				if (result.type === 'success') {
					const savedFavourite = slots.some((slot) => String(slot) === formData.get('destination'));
					destination = '';
					if (savedFavourite) await loadOptions();
				}
			} finally {
				saving = false;
			}
		};
	};
</script>

<div
	class="mt-2 grid gap-2 rounded-xl border border-border bg-background/85 p-3 text-sm text-foreground"
>
	{#if loading}
		<p role="status">Loading save options…</p>
	{:else if loadError}
		<p role="status">{loadError}</p>
		<button
			type="button"
			class="cursor-pointer justify-self-start font-medium underline"
			onclick={loadOptions}>Try again</button
		>
	{:else if canFavourite || lists.length}
		<form
			method="POST"
			action={`${profileHref}?/pick`}
			use:enhance={save}
			class="grid min-w-0 gap-2"
		>
			{#if episodeId}
				<input type="hidden" name="episode_id" value={episodeId} />
			{:else}
				<input type="hidden" name="media_id" value={mediaId} />
			{/if}
			<label class="grid min-w-0 gap-1">
				<span>Save to</span>
				<select
					name="destination"
					bind:value={destination}
					required
					disabled={saving}
					class="min-h-10 w-full min-w-0 rounded-md border border-border bg-background px-2"
				>
					<option value="" disabled>Choose where to save</option>
					{#if lists.length}
						<optgroup label="Your lists">
							{#each lists as list (list.id)}
								<option value={list.id}>{list.title}{list.is_public ? '' : ' (only you)'}</option>
							{/each}
						</optgroup>
					{/if}
					{#if canFavourite}
						<optgroup label="Top favourites">
							{#each slots as slot (slot)}
								<option value={String(slot)}
									>{favorites[slot]
										? `Replace #${slot}: ${favorites[slot]}`
										: `Favourite #${slot}`}</option
								>
							{/each}
						</optgroup>
					{/if}
				</select>
			</label>
			<button
				type="submit"
				disabled={!destination || saving}
				class="min-h-10 cursor-pointer rounded-md bg-primary px-3 font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
			>
				{saving ? 'Saving…' : 'Save title'}
			</button>
		</form>
	{/if}
	{#if !episode && !loading && !loadError && !lists.length}
		<a class="justify-self-start underline" href={`${profileHref}#lists-title`}>Create a list</a>
	{/if}
	{#if message}
		<p role="status" class:text-destructive={failed}>{message}</p>
	{/if}
</div>
