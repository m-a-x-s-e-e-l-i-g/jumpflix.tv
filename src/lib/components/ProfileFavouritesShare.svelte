<script lang="ts">
	import Share from '@lucide/svelte/icons/share-2';
	import Download from '@lucide/svelte/icons/download';
	import {
		Dialog,
		DialogTrigger,
		DialogContent,
		DialogTitle,
		DialogDescription
	} from '$lib/components/ui/dialog';
	import { renderFavouritesShareImage } from '$lib/tv/favourites-share-image';

	let {
		displayName,
		favourites
	}: {
		displayName: string;
		favourites: Parameters<typeof renderFavouritesShareImage>[1];
	} = $props();
	let open = $state(false);
	let image = $state<{ file: File; url: string }>();
	let problem = $state('');
	const canShare = $derived(
		!!image &&
			typeof navigator.share === 'function' &&
			navigator.canShare?.({ files: [image.file] })
	);
	const buttonClass =
		'inline-flex min-h-[2.6rem] cursor-pointer items-center justify-center gap-2 rounded-[0.45rem] border border-border px-3 text-sm font-semibold hover:bg-muted';

	$effect(() => {
		if (!open) return;
		image = undefined;
		problem = '';
		const generation = new AbortController();
		let previewUrl: string | undefined;
		renderFavouritesShareImage(displayName, favourites, generation.signal)
			.then((png) => {
				if (generation.signal.aborted) return;
				previewUrl = URL.createObjectURL(png);
				image = {
					file: new File([png], 'jumpflix-favourites.png', { type: 'image/png' }),
					url: previewUrl
				};
			})
			.catch(() => {
				if (!generation.signal.aborted)
					problem = 'Could not create the image. Close this window and try again.';
			});
		return () => {
			generation.abort();
			if (previewUrl) URL.revokeObjectURL(previewUrl);
		};
	});

	async function shareImage() {
		if (!canShare || !image) return;
		problem = '';
		try {
			await navigator.share({ title: 'My Jumpflix favourites', files: [image.file] });
		} catch (issue) {
			if (!(issue instanceof Error && issue.name === 'AbortError')) {
				problem = 'Could not share the image. You can still download it.';
			}
		}
	}
</script>

<Dialog bind:open>
	<DialogTrigger class={`${buttonClass} bg-background`}>
		<Share size={15} aria-hidden="true" />
		Share favourites
	</DialogTrigger>
	<DialogContent
		class="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl"
	>
		<DialogTitle class="pr-10">Share your favourites</DialogTitle>
		<DialogDescription class="sr-only"
			>Preview and download your Jumpflix favourites image.</DialogDescription
		>
		{#if image}
			<img
				class="mx-auto max-h-[58dvh] w-auto max-w-full rounded-lg object-contain"
				src={image.url}
				alt="Your top favourites with JUMPFLIX.TV branding"
			/>
			<div class="flex flex-wrap justify-end gap-2">
				<a class={buttonClass} href={image.url} download={image.file.name}>
					<Download size={15} aria-hidden="true" />
					Download PNG
				</a>
				{#if canShare}
					<button
						type="button"
						class={`${buttonClass} border-primary bg-primary text-primary-foreground hover:bg-primary/85`}
						onclick={shareImage}
					>
						<Share size={15} aria-hidden="true" />
						Share image
					</button>
				{/if}
			</div>
		{:else if !problem}
			<p class="text-sm text-muted-foreground" role="status">Creating your image…</p>
		{/if}
		{#if problem}<p class="text-sm text-muted-foreground" role="status">{problem}</p>{/if}
	</DialogContent>
</Dialog>
