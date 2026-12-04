<script lang="ts">
	import { dev } from '$app/env';
	import { Image } from '@unpic/svelte';
	import type { HTMLImgAttributes } from 'svelte/elements';

	type Props = Omit<HTMLImgAttributes, 'width' | 'height'> & { width: number; height: number };
	let { src, width, height, ...props }: Props = $props();
</script>

{#if src?.startsWith('https://jumpflix-posters.b-cdn.net/images/posters/')}
	<img
		{...props}
		{src}
		alt={props.alt ?? ''}
		style:object-fit="cover"
		style:width="100%"
		style:max-width={`${width}px`}
		style:max-height={`${height}px`}
		style:aspect-ratio={`${width} / ${height}`}
	/>
{:else}
	<Image {...props} {src} {width} {height} layout="constrained" cdn={dev ? undefined : 'netlify'} />
{/if}
