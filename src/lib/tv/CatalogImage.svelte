<script lang="ts">
	import { dev } from '$app/env';
	import { Image } from '@unpic/svelte';
	import type { HTMLImgAttributes } from 'svelte/elements';
	import { BUNNY_POSTER_BASE, responsivePoster } from './poster-variants';

	type Props = Omit<HTMLImgAttributes, 'width' | 'height' | 'srcset'> & {
		width: number;
		height: number;
	};
	let { src, width, height, sizes, ...props }: Props = $props();
	let originalOnly = $state<string | null>(null);
	const slotWidth = $derived(sizes ?? `${width}px`);
	const variants = $derived(
		responsivePoster(src, props.loading === 'lazy' ? `auto, ${slotWidth}` : slotWidth)
	);
</script>

{#if src?.startsWith(BUNNY_POSTER_BASE)}
	<img
		{...props}
		{...originalOnly === src ? {} : variants}
		{src}
		alt={props.alt ?? ''}
		onerror={(event) => {
			if (src && originalOnly !== src) originalOnly = src;
			else props.onerror?.(event);
		}}
		style:object-fit="cover"
		style:width="100%"
		style:max-width={`${width}px`}
		style:max-height={`${height}px`}
		style:aspect-ratio={`${width} / ${height}`}
	/>
{:else}
	<Image {...props} {src} {width} {height} layout="constrained" cdn={dev ? undefined : 'netlify'} />
{/if}
