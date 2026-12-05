<script lang="ts">
	import { onMount } from 'svelte';
	import { localizeHref } from '$lib/paraglide/runtime';

	const activities = ['snack', 'look', 'run', 'flip'] as const;
	let activity = $state<(typeof activities)[number]>();
	let ready = $state(false);
	onMount(() => {
		ready = true;
	});
</script>

<a href={localizeHref('/')} aria-label="JUMPFLIX" data-sveltekit-reload>
	<span
		class="idle"
		class:ready
		aria-hidden="true"
		onanimationiteration={(event) => {
			if (event.target !== event.currentTarget) return;
			const choices = activities.filter((move) => move !== activity);
			activity = choices[Math.floor(Math.random() * choices.length)];
		}}
	>
		<span class="actor" data-action={activity}>
			<span class="cel"></span>
		</span>
	</span>
</a>

<style>
	a,
	.idle,
	.actor,
	.cel {
		display: block;
		width: 112px;
		height: 112px;
	}
	.cel {
		background: url('/images/jumpflix-mascot.webp') 0 0 / 600% 300% no-repeat;
	}
	a:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}

	@media (prefers-reduced-motion: no-preference) {
		.idle.ready {
			transform-origin: center bottom;
			animation: idle-sway 10s ease-in-out infinite;
		}
		[data-action='snack'] .cel {
			animation: snack 3.8s step-end;
		}
		[data-action='look'] .cel {
			animation: look 2.8s step-end;
		}
		[data-action='run'] {
			animation: dash 2.16s linear;
		}
		[data-action='run'] .cel {
			animation: stride 360ms steps(6, jump-none) 6;
		}
		[data-action='flip'] {
			animation: somersault 2.4s linear;
		}
		[data-action='flip'] .cel {
			animation: flip-poses 2.4s step-end;
		}
	}

	@keyframes idle-sway {
		0%,
		100% {
			transform: none;
		}
		30% {
			transform: translateX(-3px) rotate(-1.5deg);
		}
		70% {
			transform: translateX(3px) rotate(1.5deg);
		}
	}

	/* Atlas rows are jumping, snacking / looking, and running. */
	@keyframes snack {
		0%,
		74%,
		100% {
			background-position: 0 0;
		}
		6% {
			background-position: 0 50%;
		}
		14% {
			background-position: 20% 50%;
		}
		25% {
			background-position: 40% 50%;
		}
		39% {
			background-position: 60% 50%;
		}
		46%,
		60% {
			background-position: 80% 50%;
		}
		53%,
		68% {
			background-position: 100% 0;
		}
	}
	@keyframes look {
		0%,
		78%,
		100% {
			background-position: 0 0;
			transform: scaleX(1);
		}
		10% {
			background-position: 100% 50%;
			transform: scaleX(1);
		}
		40% {
			background-position: 100% 0;
			transform: scaleX(1);
		}
		46% {
			background-position: 100% 50%;
			transform: scaleX(-1);
		}
	}
	@keyframes stride {
		from {
			background-position: 0 100%;
		}
		to {
			background-position: 100% 100%;
		}
	}
	@keyframes dash {
		0%,
		100% {
			transform: translateX(0) scaleX(1);
		}
		49.9% {
			transform: translateX(56px) scaleX(1);
		}
		50% {
			transform: translateX(56px) scaleX(-1);
		}
		99.9% {
			transform: translateX(0) scaleX(-1);
		}
	}
	@keyframes flip-poses {
		0%,
		72%,
		100% {
			background-position: 0 0;
		}
		9% {
			background-position: 20% 0;
		}
		22% {
			background-position: 40% 0;
		}
		28% {
			background-position: 60% 0;
		}
		51% {
			background-position: 40% 0;
		}
		57% {
			background-position: 80% 0;
		}
		66% {
			background-position: 100% 0;
		}
	}
	@keyframes somersault {
		0%,
		22% {
			transform: translateY(0) rotate(0);
		}
		30% {
			transform: translateY(-27px) rotate(-65deg);
		}
		39% {
			transform: translateY(-35px) rotate(-185deg);
		}
		48% {
			transform: translateY(-25px) rotate(-295deg);
		}
		57%,
		100% {
			transform: translateY(0) rotate(-360deg);
		}
	}
</style>
