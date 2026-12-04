<script lang="ts">
	import { enhance } from '$app/forms';
	import { localizeHref } from '$lib/paraglide/runtime';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const path = $derived(localizeHref('/submissions'));
	const tabs = $derived([
		{ status: 'pending', label: 'Pending review' },
		{ status: 'added', label: 'Added to catalog' },
		...(data.canReview ? [{ status: 'declined', label: 'Declined' }] : [])
	]);
	const calendar = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
	const fieldClass = 'w-full rounded-lg border border-border bg-background px-3 py-2.5 text-base';
	const actionClass =
		'rounded-full border border-border px-4 py-2 text-sm font-medium hover:bg-muted';
</script>

<svelte:head>
	<title>Video submissions · JUMPFLIX</title>
</svelte:head>

<main class="mx-auto min-h-screen max-w-6xl px-4 pt-22 pb-14 sm:px-8 sm:pt-28">
	<header class="mb-9 max-w-2xl sm:mb-12">
		<h1 class="jf-display text-[clamp(2.5rem,6vw,4.75rem)] leading-[1.05]">Video submissions</h1>
		<p class="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
			Suggest a parkour film, series or edit. Follow what’s waiting for review and what’s made it
			into the catalog.
		</p>
		<a
			href="#submit-video"
			class="mt-4 inline-flex rounded-full border border-border px-4 py-2 text-sm font-medium hover:bg-muted md:hidden"
			>Submit a video</a
		>
	</header>

	<div class="grid items-start gap-8 md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
		<section class="min-w-0" aria-labelledby="queue-title">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h2 id="queue-title" class="jf-display text-2xl">Submission queue</h2>
				{#if data.canReview}
					<a class="text-sm underline underline-offset-4" href={localizeHref('/admin/add-movie')}
						>Add to catalog</a
					>
				{/if}
			</div>
			<nav aria-label="Submission status" class="mt-4 flex flex-wrap gap-2">
				{#each tabs as tab (tab.status)}
					<a
						class="rounded-full border border-border px-4 py-2 text-sm font-medium hover:bg-muted aria-[current=page]:border-foreground aria-[current=page]:bg-foreground aria-[current=page]:text-background"
						href={`${path}?status=${tab.status}`}
						aria-current={data.status === tab.status ? 'page' : undefined}>{tab.label}</a
					>
				{/each}
			</nav>
			{#if form?.reviewMessage}<p class="mt-4 text-sm" role="status">{form.reviewMessage}</p>{/if}
			{#if data.submitted}
				<p class="mt-4 text-sm" role="status">Thanks. Your video is in the queue.</p>
			{/if}
			{#if data.submissions.length}
				<ul class="mt-5 divide-y divide-border border-y border-border">
					{#each data.submissions as submission (submission.id)}
						<li
							id={`submission-${submission.id}`}
							class="grid scroll-mt-12 gap-2 py-4 target:bg-primary/10"
						>
							<div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
								<h3 class="min-w-0 font-semibold break-words">
									{submission.title ?? 'Untitled submission'}
								</h3>
								<time
									class="shrink-0 text-sm text-muted-foreground"
									datetime={submission.created_at}
								>
									{calendar.format(new Date(submission.created_at))}
								</time>
							</div>
							{#if submission.sourceUrl}
								<a
									class="w-fit text-sm underline underline-offset-4"
									href={submission.sourceUrl}
									target="_blank"
									rel="noopener noreferrer">Open submitted link</a
								>
							{:else if submission.source}
								<p class="text-sm break-words whitespace-pre-wrap text-muted-foreground">
									{submission.source}
								</p>
							{/if}
							{#if data.canReview && data.status === 'pending'}
								<form
									method="POST"
									action={`?/review&page=${data.page}`}
									use:enhance
									class="mt-1 flex flex-wrap items-end gap-2"
								>
									<input type="hidden" name="id" value={submission.id} />
									{#if !submission.title}
										<label class="grid w-full gap-1.5 text-sm">
											Public title
											<input class={fieldClass} name="public_title" maxlength="160" />
										</label>
									{/if}
									<button class={actionClass} name="status" value="added">Mark as added</button>
									<button class={actionClass} name="status" value="declined">Decline</button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="mt-5 border-y border-border py-8 text-muted-foreground">
					{data.status === 'added'
						? 'No submissions have been marked as added.'
						: data.status === 'declined'
							? 'No declined submissions on this page.'
							: 'No submissions waiting for review.'}
				</p>
			{/if}
			{#if data.page > 1 || data.hasMore}
				<nav aria-label="Queue pages" class="mt-5 flex gap-3">
					{#if data.page > 1}
						<a class={actionClass} href={`${path}?status=${data.status}&page=${data.page - 1}`}
							>Previous</a
						>
					{/if}
					{#if data.hasMore}
						<a class={actionClass} href={`${path}?status=${data.status}&page=${data.page + 1}`}
							>Next</a
						>
					{/if}
				</nav>
			{/if}
		</section>
		<section
			id="submit-video"
			class="jf-surface scroll-mt-6 rounded-2xl p-5"
			aria-labelledby="submit-title"
		>
			<h2 id="submit-title" class="jf-display text-2xl">Submit a video</h2>
			<form
				method="POST"
				action={`${path}?/submit`}
				use:enhance={() =>
					async ({ result, formElement, update }) => {
						if (result.type === 'redirect') formElement.reset();
						await update();
					}}
				class="mt-5 grid gap-4"
			>
				<label class="grid gap-1.5 text-sm font-medium">
					Video title
					<input
						class={fieldClass}
						name="title"
						value={form?.draft?.title ?? ''}
						required
						maxlength="160"
					/>
					<span class="font-normal text-muted-foreground"
						>The title appears in the public queue.</span
					>
				</label>
				<label class="grid gap-1.5 text-sm font-medium">
					Video link (optional)
					<input
						class={fieldClass}
						type="url"
						name="source"
						value={form?.draft?.source ?? ''}
						maxlength="400"
					/>
					<span class="font-normal text-muted-foreground">Only moderators see the link.</span>
				</label>
				{#if form?.submitError}
					<p class="text-sm text-red-300" role="alert">{form.submitError}</p>
				{/if}
				<button
					class="w-fit rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/85"
				>
					Submit video
				</button>
			</form>
		</section>
	</div>
</main>
