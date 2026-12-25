<script lang="ts">
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import {
		Root,
		Trigger,
		Close,
		DialogContent,
		DialogTitle,
		DialogDescription
	} from '$lib/components/ui/dialog';
	import { DEFAULT_POSTER_PROMPT, MAX_POSTER_PROMPT_LENGTH } from '$lib/poster-prompt';

	let {
		title,
		source,
		busy,
		onGenerate
	}: {
		title: string;
		source: 'youtube' | 'series' | 'poster';
		busy: boolean;
		onGenerate: (prompt: string) => void;
	} = $props();

	let open = $state(false);
	let prompt = $state(DEFAULT_POSTER_PROMPT);
	let editor: HTMLTextAreaElement;
	const promptId = $props.id();

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!open || busy || !prompt.trim()) return;
		open = false;
		onGenerate(prompt.trim());
	}
</script>

<Root
	bind:open
	onOpenChange={(next) => {
		if (next) prompt = DEFAULT_POSTER_PROMPT;
	}}
>
	<Trigger disabled={busy}>
		{#snippet child({ props })}
			<button
				{...props}
				type="button"
				class="detail-poster-refresh"
				data-busy={busy}
				aria-busy={busy}
				title="Edit the prompt and refresh this poster"
			>
				<RefreshCwIcon class="h-4 w-4" />
				<span>{busy ? 'Refreshing…' : 'Refresh poster'}</span>
			</button>
		{/snippet}
	</Trigger>
	<DialogContent
		class="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-xl gap-5 overflow-y-auto rounded-2xl border-white/15 bg-slate-950 p-5 text-white sm:rounded-2xl sm:p-6"
		onOpenAutoFocus={(event) => {
			event.preventDefault();
			editor.focus();
		}}
	>
		<div class="space-y-2">
			<DialogTitle class="pr-7 text-xl leading-tight wrap-anywhere"
				>Refresh poster for {title}</DialogTitle
			>
			<DialogDescription class="text-sm leading-5 text-slate-300">
				{#if source === 'series'}
					Use the thumbnail of the first available YouTube episode to generate a new series poster.
				{:else if source === 'poster'}
					Generate a new poster using the current artwork as the reference.
				{:else}
					Generate a new poster from the YouTube thumbnail.
				{/if}
				It will replace the current poster when ready.
			</DialogDescription>
		</div>
		<form onsubmit={submit} class="grid gap-5">
			<div>
				<div class="mb-2 flex items-center justify-between gap-2">
					<label class="text-sm font-semibold" for={promptId}>Prompt</label>
					<button
						type="button"
						class="cursor-pointer rounded text-sm text-slate-200 underline underline-offset-4 hover:text-white disabled:cursor-default disabled:text-slate-400 disabled:no-underline"
						disabled={prompt === DEFAULT_POSTER_PROMPT}
						onclick={() => {
							prompt = DEFAULT_POSTER_PROMPT;
							editor.focus();
						}}>Reset to default</button
					>
				</div>
				<textarea
					id={promptId}
					bind:this={editor}
					bind:value={prompt}
					required
					maxlength={MAX_POSTER_PROMPT_LENGTH}
					rows="6"
					class="block w-full resize-y rounded-xl border border-white/20 bg-white/5 p-3 text-base leading-6 text-white focus:border-white/60 focus:outline-none"
				></textarea>
				<div class="mt-2 flex justify-between gap-3 text-xs text-slate-400">
					<span>Changes apply only to this refresh.</span>
					<span class="tabular-nums">{prompt.length}/{MAX_POSTER_PROMPT_LENGTH}</span>
				</div>
			</div>
			<div class="flex justify-end gap-3">
				<Close
					type="button"
					class="cursor-pointer rounded-full px-3 py-2.5 text-sm font-medium hover:bg-white/10"
					>Cancel</Close
				>
				<button
					type="submit"
					disabled={busy || !prompt.trim()}
					class="cursor-pointer rounded-full bg-[#d80916] px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-600 disabled:cursor-default disabled:opacity-50"
					>Generate poster</button
				>
			</div>
		</form>
	</DialogContent>
</Root>

<style>
	.detail-poster-refresh {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		border-radius: 999px;
		border: 1px solid rgba(248, 250, 252, 0.22);
		background:
			linear-gradient(145deg, rgba(229, 9, 20, 0.82), rgba(102, 12, 18, 0.88)),
			rgba(15, 23, 42, 0.78);
		color: rgba(255, 248, 248, 0.96);
		padding: 0.44rem 0.68rem;
		font-size: 0.58rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		backdrop-filter: blur(16px) saturate(125%);
		-webkit-backdrop-filter: blur(16px) saturate(125%);
		box-shadow: 0 12px 24px -20px rgba(0, 0, 0, 0.75);
		transition:
			transform 180ms cubic-bezier(0.16, 1, 0.3, 1),
			box-shadow 180ms cubic-bezier(0.16, 1, 0.3, 1),
			border-color 180ms cubic-bezier(0.16, 1, 0.3, 1),
			opacity 180ms cubic-bezier(0.16, 1, 0.3, 1);
	}

	.detail-poster-refresh :global(svg) {
		height: 0.8rem;
		width: 0.8rem;
	}

	.detail-poster-refresh:hover:not(:disabled),
	.detail-poster-refresh:focus-visible {
		transform: translateY(-1px);
		border-color: rgba(255, 237, 237, 0.38);
		box-shadow: 0 16px 32px -24px rgba(122, 10, 20, 0.85);
		outline: none;
	}

	.detail-poster-refresh:disabled {
		cursor: wait;
		opacity: 0.88;
	}

	.detail-poster-refresh[data-busy='true'] :global(svg) {
		animation: detail-poster-spin 1s linear infinite;
	}

	@keyframes detail-poster-spin {
		from {
			transform: rotate(0deg);
		}

		to {
			transform: rotate(360deg);
		}
	}
</style>
