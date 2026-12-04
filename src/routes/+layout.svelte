<script lang="ts">
	import { deLocalizeUrl, localizeHref } from '$lib/paraglide/runtime';
	import '../app.css';
	import { onDestroy, onMount, setContext } from 'svelte';
	import { get } from 'svelte/store';
	import type { Action } from 'svelte/action';
	import { navigating, page } from '$app/state';
	import { goto, invalidateAll } from '$app/navigation';
	import type { ContentItem } from '$lib/tv/types';
	import { supabase } from '$lib/supabaseClient';
	import { session, user, loading } from '$lib/stores/authStore';
	import {
		Sheet as SheetRoot,
		SheetTrigger,
		SheetContent,
		SheetHeader,
		SheetTitle
	} from '$lib/components/ui/sheet';
	import CogIcon from '@lucide/svelte/icons/cog';
	import HomeIcon from '@lucide/svelte/icons/home';
	import BarChart3Icon from '@lucide/svelte/icons/bar-chart-3';
	import MapIcon from '@lucide/svelte/icons/map';
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import GithubIcon from '@lucide/svelte/icons/github';
	import GlobeIcon from '@lucide/svelte/icons/globe';
	import LoaderIcon from '@lucide/svelte/icons/loader-circle';
	import { Toaster, toast } from 'svelte-sonner';
	import { getLocale, setLocale } from '$lib/paraglide/runtime.js';
	import { m } from '$lib/paraglide/messages.js';
	import TvPage from '$lib/tv/TvPage.svelte';
	import PWAInstallPrompt from '$lib/components/PWAInstallPrompt.svelte';
	import UserProfileButton from '$lib/components/UserProfileButton.svelte';
	import HelpTipsButton from '$lib/components/HelpTipsButton.svelte';
	import Switch from '$lib/components/ui/Switch.svelte';
	import { withUtm } from '$lib/utils';
	import { familySafeOnly, selectedEpisode as selectedEpisodeStore } from '$lib/tv/store';
	import XPopMark from '$lib/components/XPopMark.svelte';
	import { awardUserXp, type UserXpSummary } from '$lib/xp';
	import {
		SCROLL_CONTEXT_KEY,
		type ScrollSubscriber,
		type ScrollSubscription
	} from '$lib/scroll-context';
	import { initWatchHistory } from '$lib/tv/watchHistory';
	import { XPOP_AWARDED_EVENT, type XPopAwardDetail } from '$lib/xpop-events';
	// We'll access the underlying custom element via a store reference set in the prompt component
	let pwaInstallRef: any = null;

	type XPopOverlayParticle = {
		id: number;
		left: number;
		top: number;
		size: number;
		driftX: number;
		driftY: number;
		rotate: number;
		duration: number;
		delay: number;
		variant: 'burst' | 'float';
		opacity: number;
	};

	type XPopOverlayReward = {
		id: number;
		amount: number;
		label: string;
		particles: XPopOverlayParticle[];
	};

	function isStandaloneMode() {
		if (typeof window === 'undefined') return false;
		return (
			window.matchMedia('(display-mode: standalone)').matches ||
			(navigator as any).standalone === true
		);
	}

	function openPwaInstallPrompt() {
		if (isStandaloneMode()) {
			toast.message(m.install_installed());
			return;
		}
		if (!pwaInstallRef || typeof pwaInstallRef.showDialog !== 'function') {
			if (import.meta.env.DEV) {
				toast.message(m.install_dev());
			} else {
				toast.message(m.install_not_available());
			}
			return;
		}
		try {
			pwaInstallRef.showDialog(true);
		} catch {
			toast.error(m.install_error());
		}
	}

	onMount(() => {
		if (import.meta.env.PROD) void import('$lib/performance').then(({ startWebVitals }) => startWebVitals()).catch(() => {});
	});

	// data from +layout.ts
	let { children, data } = $props<{
		children: any;
		data: {
			content?: ContentItem[];
			item?: ContentItem | null;
			initialEpisodeNumber?: number | null;
			initialSeasonNumber?: number | null;
			userXp: UserXpSummary | null;
			session: any;
			user: any;
			isAdmin?: boolean;
		};
	}>();

	// current locale from Paraglide (reactive state)
	let currentLocale: 'en' | 'nl' | 'ja' = $state(getLocale() as any);
	let sheetOpen = $state(false);
	let reduceMotion = $state(false);
	let systemReduceMotion = $state(false);
	let showPopcorn = $state(false);
	let showNavigationLoading = $state(false);
	let navigationLoadingTimer: ReturnType<typeof setTimeout> | null = null;
	let navigationLoadingExitTimer: ReturnType<typeof setTimeout> | null = null;
	let navigationLoadingStartedAt = 0;
	let currentUserXp = $state<UserXpSummary | null>(data.userXp);
	let xPopQueue = $state<XPopAwardDetail[]>([]);
	let activeXPopReward = $state<XPopOverlayReward | null>(null);
	let xPopRewardSeed = 0;
	let xPopParticleSeed = 0;
	let xPopTimer: ReturnType<typeof setTimeout> | null = null;

	const isAdminRoute = $derived(deLocalizeUrl(page.url.href).pathname.startsWith('/admin'));
	function isStatsRouteId(routeId: string | null | undefined) {
		return routeId === '/stats' || routeId === '/stats/[userId]' || routeId === '/profile/[userId]/stats';
	}
	const isStatsRoute = $derived(isStatsRouteId(page.route.id));
	const isMemberRoute = $derived(deLocalizeUrl(page.url.href).pathname.startsWith('/profile/'));
	const isAboutRoute = $derived(deLocalizeUrl(page.url.href).pathname === '/about');
	const isSubmissionsRoute = $derived(deLocalizeUrl(page.url.href).pathname === '/submissions');
	const isCostsRoute = $derived(/\/costs$/.test(String(deLocalizeUrl(page.url.href).pathname)));
	const isLegalRoute = $derived(
		deLocalizeUrl(page.url.href).pathname === '/privacy-policy' || deLocalizeUrl(page.url.href).pathname === '/terms-of-service'
	);
	const isVideoMapRoute = $derived(
		deLocalizeUrl(page.url.href).pathname === '/video-map' || deLocalizeUrl(page.url.href).pathname.startsWith('/video-map/')
	);
	const isAutoplayRoute = $derived(String(deLocalizeUrl(page.url.href).pathname) === '/autoplay');
	const isDetailRoute = $derived(
		deLocalizeUrl(page.url.href).pathname.startsWith('/movie/') || deLocalizeUrl(page.url.href).pathname.startsWith('/series/')
	);
	const isPeopleRoute = $derived(deLocalizeUrl(page.url.href).pathname.startsWith('/people/'));
	const isNavigatingToStats = $derived(isStatsRouteId(navigating.to?.route.id));

	// Give slower client-side navigations a quiet, global progress signal without
	// flashing it for links that resolve immediately.
	$effect(() => {
		const isNavigating = navigating.to !== null;

		if (isNavigating) {
			if (navigationLoadingExitTimer) {
				clearTimeout(navigationLoadingExitTimer);
				navigationLoadingExitTimer = null;
			}

			if (!showNavigationLoading && !navigationLoadingTimer) {
				navigationLoadingTimer = setTimeout(() => {
					navigationLoadingTimer = null;
					if (navigating.to) {
						navigationLoadingStartedAt = Date.now();
						showNavigationLoading = true;
					}
				}, 140);
			}
			return;
		}

		if (navigationLoadingTimer) {
			clearTimeout(navigationLoadingTimer);
			navigationLoadingTimer = null;
		}

		if (showNavigationLoading && !navigationLoadingExitTimer) {
			const minimumVisibleTime = 220;
			const elapsed = Date.now() - navigationLoadingStartedAt;
			const remaining = Math.max(0, minimumVisibleTime - elapsed);
			navigationLoadingExitTimer = setTimeout(() => {
				navigationLoadingExitTimer = null;
				showNavigationLoading = false;
			}, remaining);
		}
	});

	onDestroy(() => {
		if (navigationLoadingTimer) clearTimeout(navigationLoadingTimer);
		if (navigationLoadingExitTimer) clearTimeout(navigationLoadingExitTimer);
	});

	let lastScrollY = 0;
	const scrollSubscribers = new Set<ScrollSubscriber>();

	const subscribeToScroll: ScrollSubscription = (subscriber) => {
		scrollSubscribers.add(subscriber);
		subscriber(reduceMotion ? 0 : lastScrollY);
		return () => {
			scrollSubscribers.delete(subscriber);
		};
	};

	setContext(SCROLL_CONTEXT_KEY, subscribeToScroll);

	function notifyScrollSubscribers(value: number) {
		for (const subscriber of scrollSubscribers) {
			subscriber(value);
		}
	}

	function recomputeReduceMotion() {
		const next = systemReduceMotion;
		if (next === reduceMotion) {
			return;
		}
		reduceMotion = next;
		if (typeof window !== 'undefined') {
			updatePopcornTransforms(reduceMotion ? 0 : window.scrollY, true);
		}
	}
	const langs = [
		{ code: 'en' as const, flag: '🇬🇧', label: 'English' },
		{ code: 'nl' as const, flag: '🇳🇱', label: 'Nederlands' },
		{ code: 'ja' as const, flag: '🇯🇵', label: '日本語' }
	];

	type PopcornSpec = {
		id: number;
		left: number;
		top: number;
		size: number;
		depth: number;
		floatDuration: number;
		floatDelay: number;
		sway: number;
		opacity: number;
		rotateBase: number;
		rotateFactor: number;
	};

	const popcorns: PopcornSpec[] = [
		{
			id: 0,
			left: 6,
			top: -4,
			size: 160,
			depth: 0.12,
			floatDuration: 26,
			floatDelay: 0,
			sway: 24,
			opacity: 0.52,
			rotateBase: -6,
			rotateFactor: 0.016
		},
		{
			id: 1,
			left: 78,
			top: 6,
			size: 120,
			depth: 0.18,
			floatDuration: 24,
			floatDelay: -6,
			sway: -18,
			opacity: 0.48,
			rotateBase: 8,
			rotateFactor: -0.02
		},
		{
			id: 2,
			left: 52,
			top: 18,
			size: 190,
			depth: 0.32,
			floatDuration: 30,
			floatDelay: -12,
			sway: 28,
			opacity: 0.4,
			rotateBase: -12,
			rotateFactor: 0.014
		},
		{
			id: 3,
			left: 18,
			top: 42,
			size: 130,
			depth: 0.46,
			floatDuration: 28,
			floatDelay: -3,
			sway: 16,
			opacity: 0.36,
			rotateBase: 5,
			rotateFactor: -0.018
		},
		{
			id: 4,
			left: 64,
			top: 54,
			size: 176,
			depth: 0.26,
			floatDuration: 32,
			floatDelay: -15,
			sway: -22,
			opacity: 0.42,
			rotateBase: -3,
			rotateFactor: 0.017
		},
		{
			id: 5,
			left: 88,
			top: 70,
			size: 140,
			depth: 0.38,
			floatDuration: 22,
			floatDelay: -9,
			sway: 14,
			opacity: 0.35,
			rotateBase: 10,
			rotateFactor: -0.015
		},
		{
			id: 6,
			left: 34,
			top: 78,
			size: 164,
			depth: 0.22,
			floatDuration: 27,
			floatDelay: -5,
			sway: -20,
			opacity: 0.44,
			rotateBase: -8,
			rotateFactor: 0.019
		}
	];
	const activePopcorns = $derived(popcorns);

	$effect(() => {
		currentUserXp = data.userXp;
	});

	function clearXPopTimer() {
		if (!xPopTimer) return;
		clearTimeout(xPopTimer);
		xPopTimer = null;
	}

	function buildXPopParticles(): XPopOverlayParticle[] {
		const burstParticles = Array.from({ length: 11 }, (_, index) => ({
			id: ++xPopParticleSeed,
			left: 76 + Math.random() * 14,
			top: 36 + Math.random() * 20,
			size: 10 + Math.random() * 9,
			driftX: -124 + Math.random() * 72,
			driftY: -36 - Math.random() * 38,
			rotate: -34 + Math.random() * 68,
			duration: 560 + Math.random() * 220,
			delay: index * 16,
			variant: 'burst' as const,
			opacity: 0.78 + Math.random() * 0.18
		}));

		const floatParticles = Array.from({ length: 5 }, (_, index) => ({
			id: ++xPopParticleSeed,
			left: 78 + Math.random() * 12,
			top: 30 + Math.random() * 24,
			size: 8 + Math.random() * 6,
			driftX: -82 + Math.random() * 42,
			driftY: -58 - Math.random() * 32,
			rotate: -22 + Math.random() * 44,
			duration: 840 + Math.random() * 240,
			delay: 70 + index * 30,
			variant: 'float' as const,
			opacity: 0.38 + Math.random() * 0.18
		}));

		return [...burstParticles, ...floatParticles];
	}

	function playNextXPopReward() {
		if (activeXPopReward || xPopQueue.length === 0) return;
		const [nextReward, ...remaining] = xPopQueue;
		xPopQueue = remaining;
		activeXPopReward = {
			id: ++xPopRewardSeed,
			amount: nextReward.amount,
			label: nextReward.label,
			particles: buildXPopParticles()
		};
		clearXPopTimer();
		xPopTimer = setTimeout(() => {
			activeXPopReward = null;
			xPopTimer = null;
			playNextXPopReward();
		}, reduceMotion ? 650 : 1100);
	}

	function queueXPopReward(detail: XPopAwardDetail) {
		currentUserXp = awardUserXp(currentUserXp, detail.kind, detail.count);
		xPopQueue = [...xPopQueue, detail];
		playNextXPopReward();
	}

	const PARALLAX_STRENGTH = 0.06;
	const SCROLL_UPDATE_THRESHOLD = 6; // Minimum scroll delta (px) before refreshing parallax to cut down style recalculations
	type PopcornEntry = {
		node: HTMLElement;
		spec: PopcornSpec;
		lastTranslate: number;
		lastRotate: number;
	};

	const popcornEntries = new Set<PopcornEntry>();

	function applyPopcornTransform(entry: PopcornEntry, scrollValue: number, motionReduced: boolean) {
		const { node, spec } = entry;
		if (!node) return;
		if (motionReduced) {
			node.style.transform = `translate3d(0, 0, 0) rotate(${spec.rotateBase}deg)`;
			entry.lastTranslate = 0;
			entry.lastRotate = spec.rotateBase;
			return;
		}
		const translateY = scrollValue * spec.depth * PARALLAX_STRENGTH;
		const rotate = spec.rotateBase + scrollValue * spec.rotateFactor;
		if (
			Math.abs(entry.lastTranslate - translateY) < 0.1 &&
			Math.abs(entry.lastRotate - rotate) < 0.1
		) {
			return;
		}
		node.style.transform = `translate3d(0, ${translateY}px, 0) rotate(${rotate}deg)`;
		entry.lastTranslate = translateY;
		entry.lastRotate = rotate;
	}

	function updatePopcornTransforms(scrollValue: number, force = false) {
		const effective = reduceMotion ? 0 : scrollValue;
		if (!force && Math.abs(effective - lastScrollY) < SCROLL_UPDATE_THRESHOLD) {
			return;
		}
		lastScrollY = effective;
		for (const entry of popcornEntries) {
			applyPopcornTransform(entry, effective, reduceMotion);
		}
		notifyScrollSubscribers(effective);
	}

	const popcornParallax: Action<HTMLElement, PopcornSpec> = (node, spec) => {
		const entry: PopcornEntry = { node, spec, lastTranslate: 0, lastRotate: spec.rotateBase };
		popcornEntries.add(entry);
		applyPopcornTransform(entry, reduceMotion ? 0 : lastScrollY, reduceMotion);
		return {
			update(newSpec: PopcornSpec) {
				entry.spec = newSpec;
				entry.lastRotate = newSpec.rotateBase;
				applyPopcornTransform(entry, reduceMotion ? 0 : lastScrollY, reduceMotion);
			},
			destroy() {
				popcornEntries.delete(entry);
			}
		};
	};

	function addEventListeners(): () => void {
		if (typeof window === 'undefined') return () => {};

		const handleXPopAwarded = (event: Event) => {
			const detail = (event as CustomEvent<XPopAwardDetail>).detail;
			if (!detail?.amount || detail.amount <= 0) return;
			queueXPopReward(detail);
		};

		window.addEventListener(XPOP_AWARDED_EVENT, handleXPopAwarded as EventListener);

		return () => {
			window.removeEventListener(XPOP_AWARDED_EVENT, handleXPopAwarded as EventListener);
			clearXPopTimer();
		};
	}

	function setupScrollEffects(): () => void {
		if (typeof window === 'undefined') return () => {};
		const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
		let rafId = 0;
		let pendingScroll = window.scrollY;

		const applyScroll = (value: number) => {
			const clamped = Math.max(0, value);
			updatePopcornTransforms(reduceMotion ? 0 : clamped, true);
		};

		const handleScroll = () => {
			if (reduceMotion) return;
			pendingScroll = window.scrollY;
			if (rafId) return;
			rafId = window.requestAnimationFrame(() => {
				updatePopcornTransforms(pendingScroll);
				rafId = 0;
			});
		};

		const handleMotionPreference = (event: MediaQueryListEvent) => {
			systemReduceMotion = event.matches;
			recomputeReduceMotion();
			if (reduceMotion) {
				if (rafId) {
					window.cancelAnimationFrame(rafId);
					rafId = 0;
				}
				updatePopcornTransforms(0, true);
			} else {
				updatePopcornTransforms(window.scrollY, true);
			}
		};

		systemReduceMotion = motionQuery.matches;
		recomputeReduceMotion();
		applyScroll(window.scrollY);

		motionQuery.addEventListener('change', handleMotionPreference);
		window.addEventListener('scroll', handleScroll, { passive: true });

		return () => {
			motionQuery.removeEventListener('change', handleMotionPreference);
			window.removeEventListener('scroll', handleScroll);
			if (rafId) {
				window.cancelAnimationFrame(rafId);
			}
		};
	}

	onMount(() => {
		if (typeof window === 'undefined') return;

		requestAnimationFrame(() => {
			showPopcorn = true;
		});

		const runIdle = (task: () => void) => {
			if ('requestIdleCallback' in window) {
				(
					window as Window & {
						requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => void;
					}
				).requestIdleCallback(task, { timeout: 1500 });
			} else {
				setTimeout(task, 0);
			}
		};

		const handlePwaInstallElement = (event: Event) => {
			const detail = (event as CustomEvent).detail;
			if (detail) {
				pwaInstallRef = detail;
			}
		};

		pwaInstallRef = document.querySelector('pwa-install');
		window.addEventListener('pwa-install-element', handlePwaInstallElement as EventListener);

		// Initialize auth stores with data from server
		if (data.session) {
			session.set(data.session);
			user.set(data.user);
		}
		loading.set(false);

		runIdle(() => {
			// Force session refresh to ensure we have the latest auth state
			// This helps recover from stale cached states and account switching issues
			const refreshTimeout = setTimeout(() => {
				console.warn('[Auth Debug] Session refresh timed out');
			}, 5000);

			supabase.auth
				.getSession()
				.then(({ data: freshSession, error }) => {
					clearTimeout(refreshTimeout);

					if (error) {
						console.error('[Auth Debug] Error refreshing session:', error);
						return;
					}

					const serverUserId = data.session?.user?.id;
					const clientUserId = freshSession.session?.user?.id;

					// Detect account mismatch - this is the critical issue!
					if (serverUserId && clientUserId && serverUserId !== clientUserId) {
						console.error('[Auth Debug] ACCOUNT MISMATCH DETECTED!', {
							serverUserId,
							clientUserId,
							serverEmail: data.user?.email,
							clientEmail: freshSession.session?.user?.email
						});

						// Force a full page reload to clear the stale state
						toast.error('Session mismatch detected. Reloading...');
						setTimeout(() => window.location.reload(), 1000);
						return;
					}

					if (freshSession.session && !data.session) {
						// We have a valid session that wasn't passed from server
						// This can happen with service worker caching issues
						console.warn('[Auth Debug] Found valid session not passed from server, updating...');
						session.set(freshSession.session);
						user.set(freshSession.session.user);
					} else if (!freshSession.session && data.session) {
						// Server said we're logged in but client doesn't have session
						// This is the "broken session" state - client cookies are invalid
						toast.error('Your session is invalid. Please sign in again.');

						// Force sign out to clear the broken state
						supabase.auth.signOut({ scope: 'local' }).then(() => {
							session.set(null);
							user.set(null);
							// Clear caches
							if ('caches' in window) {
								caches.keys().then((names) => {
									names.forEach((name) => caches.delete(name));
								});
							}
							setTimeout(() => window.location.reload(), 500);
						});
						return;
					} else if (freshSession.session && clientUserId === serverUserId) {
						// Sessions match - but let's validate the token is actually working
						// by making a quick authenticated request
						supabase.auth.getUser().then(({ data: userData, error: userError }) => {
							if (userError || !userData.user) {
								// Token is invalid even though session exists
								toast.error('Your session has expired. Please sign in again.');

								// Force sign out
								supabase.auth.signOut({ scope: 'local' }).then(() => {
									session.set(null);
									user.set(null);
									if ('caches' in window) {
										caches.keys().then((names) => {
											names.forEach((name) => caches.delete(name));
										});
									}
									setTimeout(() => window.location.reload(), 500);
								});
							} else {
								// Everything is valid, update to ensure we have the latest session data
								session.set(freshSession.session);
								user.set(freshSession.session.user);
							}
						});
					}
				})
				.catch((err) => {
					clearTimeout(refreshTimeout);
					console.error('[Auth Debug] Failed to get session:', err);
				});
		});

		// Handle Supabase auth callback from email confirmation
		const handleAuthCallback = async () => {
			const hashParams = new URLSearchParams(window.location.hash.substring(1));
			const accessToken = hashParams.get('access_token');
			const refreshToken = hashParams.get('refresh_token');
			const type = hashParams.get('type');

			if (accessToken && type) {
				try {
					// Set the session from the URL tokens
					const { data, error } = await supabase.auth.setSession({
						access_token: accessToken,
						refresh_token: refreshToken || ''
					});

					if (error) {
						console.error('Error setting session:', error);
						toast.error('Failed to confirm email. Please try again.');
					} else {
						// Explicitly update the auth stores with the new session
						if (data.session) {
							session.set(data.session);
							user.set(data.user);
						}

						if (type === 'signup') {
							toast.success('Email confirmed! Welcome to JumpFlix!');
							// Clean up the URL by removing hash
							window.history.replaceState({}, document.title, window.location.pathname);
						} else if (type === 'recovery') {
							// Redirect to password reset page if not already there
							if (!window.location.pathname.includes('/reset-password')) {
								goto('/reset-password');
								return;
							}
						}
					}

					// Clean up the URL by removing hash (if not redirecting)
					if (type !== 'recovery' || window.location.pathname.includes('/reset-password')) {
						window.history.replaceState({}, document.title, window.location.pathname);
					}
				} catch (err) {
					console.error('Auth callback error:', err);
					toast.error('An error occurred during email confirmation.');
				}
			}
		};

		runIdle(() => {
			handleAuthCallback();
		});

		// Listen for auth state changes and update stores
		const { data: authListener } = supabase.auth.onAuthStateChange((event, newSession) => {
			// Detect account switches
			const currentUserId = get(user)?.id;
			const newUserId = newSession?.user?.id;

			if (event === 'SIGNED_OUT') {
				// Clear all auth state
				session.set(null);
				user.set(null);
			} else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
				// Check if this is an account switch
				if (currentUserId && newUserId && currentUserId !== newUserId) {
					toast.message('Switching accounts...');
					// Force page reload to clear all cached state
					setTimeout(() => window.location.reload(), 500);
					return;
				}

				session.set(newSession);
				user.set(newSession?.user ?? null);
				// Re-run server load so isAdmin, userXp and other server-derived
				// data refresh after sign-in (including Google OAuth redirect).
				invalidateAll();
			} else {
				// For other events, just update the session
				session.set(newSession);
				user.set(newSession?.user ?? null);
			}
		});

		let stopWatchHistory: ReturnType<typeof initWatchHistory> | undefined;
		runIdle(() => {
			stopWatchHistory = initWatchHistory();
		});
		const cleanupFns = [
			addEventListeners(),
			setupScrollEffects(),
			() => stopWatchHistory?.(),
			() => authListener.subscription.unsubscribe(),
			() =>
				window.removeEventListener('pwa-install-element', handlePwaInstallElement as EventListener)
		];
		return () => {
			for (const cleanup of cleanupFns) {
				cleanup?.();
			}
		};
	});

	// Switch locale without full page reload for instant UX
	async function changeLocale(code: 'en' | 'nl' | 'ja') {
		await setLocale(code);
	}

	// Keep the <html lang> attribute in sync
	$effect(() => {
		if (typeof document !== 'undefined') {
			document.documentElement.setAttribute('lang', currentLocale);
		}
	});

	// Register Service Worker in production for PWA installability
	if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !import.meta.env.DEV) {
		window.addEventListener('load', () => {
			navigator.serviceWorker
				.getRegistration()
				.then((reg) => {
					if (!reg) {
						navigator.serviceWorker.register('/service-worker.js', { type: 'module' }).catch(() => {});
					} else {
						// Check for updates on page load
						reg.update().catch(() => {});
					}
				})
				.catch(() => {});
		});

		// Listen for service worker updates and prompt user to reload
		navigator.serviceWorker?.addEventListener('controllerchange', () => {
			console.log('[SW] New service worker activated, may need reload for full update');
		});
	}
</script>

<svelte:head>
	<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
	<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
	<link rel="shortcut icon" href="/favicon.ico" />
	<meta name="robots" content="index, follow, max-image-preview:large" />
	<meta name="theme-color" content="#0b1220" />
	<!-- PWA: iOS/Apple support -->
	<meta name="mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
	<meta name="apple-mobile-web-app-title" content="JUMPFLIX" />
	<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
	<!-- Open Graph / Twitter defaults -->
	<meta property="og:site_name" content="JUMPFLIX" />
	<meta property="og:type" content="website" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

{#if showPopcorn}
	<div
		class="popcorn-layer pointer-events-none fixed inset-0 z-[var(--z-index-background-decor)] overflow-hidden"
		aria-hidden="true"
		class:popcorn-hidden={reduceMotion}
	>
		{#each activePopcorns as popcorn (popcorn.id)}
			<div
				class="popcorn-item"
				use:popcornParallax={popcorn}
				style:left={`${popcorn.left}%`}
				style:top={`${popcorn.top}vh`}
				style:width={`${popcorn.size}px`}
				style:height={`${popcorn.size}px`}
			>
				<div
					class="popcorn-bob"
					style={`--popcorn-duration:${popcorn.floatDuration}s; --popcorn-delay:${popcorn.floatDelay}s; --popcorn-sway:${popcorn.sway}px;`}
					style:animation-play-state={reduceMotion ? 'paused' : 'running'}
					style:opacity={popcorn.opacity}
				>
					<img
						src="/images/popcorn.svg"
						alt="popcorn"
						class="h-full w-full object-contain"
						decoding="async"
						loading="lazy"
						fetchpriority="low"
						draggable="false"
					/>
				</div>
			</div>
		{/each}
	</div>
{/if}

<div class="relative z-[var(--z-index-content)]">
	{#if showNavigationLoading}
		<div class="navigation-loading" role="status" aria-live="polite">
			<div class="navigation-loading__bar" aria-hidden="true"></div>
			<span class="sr-only">Loading page…</span>
		</div>
	{/if}

	<!-- Top-left settings cog that opens a left-side sheet -->
	{#if !isAutoplayRoute}
	<SheetRoot bind:open={sheetOpen}>
		<nav
			class="absolute top-4 right-4 left-4 z-[var(--z-index-settings)] flex items-start justify-between gap-2"
			aria-label="Site actions"
		>
			<div class="flex items-center gap-2">
				{#if !isDetailRoute && !isPeopleRoute}
					<SheetTrigger
						aria-label={m.settings_open()}
						class="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-border bg-background/90 text-foreground shadow-sm transition hover:-translate-y-0.5 hover:bg-muted/60 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
					>
						<CogIcon class="size-5" />
						<span class="sr-only">{m.settings_open()}</span>
					</SheetTrigger>

					<HelpTipsButton />
				{/if}

				{#if isStatsRoute || isMemberRoute || isAdminRoute || isAboutRoute || isCostsRoute || isLegalRoute || isVideoMapRoute || isDetailRoute || isPeopleRoute || isSubmissionsRoute}
					<a
						href={localizeHref('/')}
						aria-label={isDetailRoute || isPeopleRoute ? m.tv_backToCatalog() : 'Catalog'}
						class={isDetailRoute || isPeopleRoute
							? 'relative inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border bg-background/90 px-3 text-sm font-medium text-foreground shadow-sm transition hover:-translate-y-0.5 hover:bg-muted/60 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none'
							: 'relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-border bg-background/90 text-foreground shadow-sm transition hover:-translate-y-0.5 hover:bg-muted/60 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none'}
					>
						{#if isDetailRoute || isPeopleRoute}
							<ArrowLeftIcon class="size-4" />
							<span>{m.tv_backToCatalog()}</span>
						{:else}
							<HomeIcon class="size-5" />
							<span class="sr-only">Catalog</span>
						{/if}
					</a>
				{/if}

				{#if !isDetailRoute && !isPeopleRoute && !isStatsRoute}
					<a
						href="/stats"
						aria-label="Stats"
						class="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-border bg-background/90 text-foreground shadow-sm transition hover:-translate-y-0.5 hover:bg-muted/60 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
					>
						<BarChart3Icon class="size-5" />
						<span class="sr-only">Stats</span>
					</a>
				{/if}

				{#if !isDetailRoute && !isPeopleRoute}
					<a
						href="/video-map"
						aria-label="Video map"
						class="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-border bg-background/90 text-foreground shadow-sm transition hover:-translate-y-0.5 hover:bg-muted/60 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
					>
						<MapIcon class="size-5" />
						<span class="sr-only">Video map</span>
					</a>
				{/if}

				{#if !isDetailRoute && !isPeopleRoute}
					{#if data?.isAdmin && $user}
						{#await import('$lib/components/AdminMenuButton.svelte') then module}
							<module.default />
						{/await}
					{/if}

					<UserProfileButton xp={currentUserXp} />
				{/if}
			</div>

			{#if isDetailRoute && $user && page.data.item}
				{#await import('$lib/components/ContentSuggestionDialog.svelte') then module}
				<module.default
					selected={page.data.item}
					selectedEpisode={$selectedEpisodeStore}
					selectedSeasonNumber={page.data.initialSeasonNumber ?? null}
					triggerAriaLabel="Suggest change / report issue"
					triggerClass="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-border bg-background/90 text-foreground shadow-sm transition hover:-translate-y-0.5 hover:bg-muted/60 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
				>
					{#snippet trigger()}
						<PencilIcon class="size-4" />
					{/snippet}
				</module.default>
				{/await}
			{/if}
		</nav>

		<SheetContent side="left" class="flex h-full flex-col p-0">
			<SheetHeader class="px-4 pt-4">
				<SheetTitle>{m.settings()}</SheetTitle>
			</SheetHeader>

			<!-- Scrollable content -->
			<div class="flex-1 overflow-y-auto p-4">
				<!-- Google Sign-In (shown only when logged out) -->
				{#if !$user && !$loading}
					<div class="mb-6">
						<p class="mb-2 text-sm text-muted-foreground">Account</p>
						<button
							onclick={async () => {
								if (!supabase) return;
								await supabase.auth.signInWithOAuth({
									provider: 'google',
									options: {
										redirectTo: `${window.location.origin}/auth/callback`
									}
								});
							}}
							class="group flex w-full items-center gap-2.5 rounded-xl border border-border bg-background/80 p-3 text-sm text-muted-foreground transition hover:-translate-y-0.5 hover:bg-muted/70 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
						>
							<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="size-4 shrink-0" aria-hidden="true">
								<path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
								<path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
								<path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
								<path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
							</svg>
							<span class="font-medium transition-colors group-hover:text-foreground">Sign in with Google</span>
						</button>
					</div>
				{/if}

				<p class="mb-2 text-sm text-muted-foreground">{m.settings_language()}</p>
				<div class="grid grid-cols-2 gap-2">
					{#each langs as l}
						<button
							class={`group relative flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-background/80 p-3 text-left text-sm transition hover:-translate-y-0.5 hover:bg-muted/70 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none ${currentLocale === l.code ? 'border-primary/60 bg-gradient-to-br from-primary/15 to-primary/5 text-foreground shadow-[0_18px_32px_-16px_rgba(59,130,246,0.55)] ring-2 ring-primary/40' : 'text-muted-foreground'}`}
							aria-pressed={currentLocale === l.code}
							onclick={() => changeLocale(l.code)}
						>
							<span class="text-lg leading-none transition-colors group-hover:text-foreground"
								>{l.flag}</span
							>
							<span
								class={`flex-1 font-medium transition-colors ${currentLocale === l.code ? 'text-foreground' : 'group-hover:text-foreground'}`}
								>{l.label}</span
							>
						</button>
					{/each}
				</div>
				<div class="mt-6">
					<p class="mb-2 text-sm text-muted-foreground">Playback</p>
					<div class="rounded-xl border border-border bg-background/80 p-3">
						<div class="flex items-start justify-between gap-4">
							<div>
								<p class="text-sm font-medium text-foreground">Family safe only</p>
								<p class="mt-1 text-xs text-muted-foreground">
									Blocks titles with content warnings from playing in autoplay and the catalog.
								</p>
							</div>
							<Switch
								checked={$familySafeOnly}
								ariaLabel="Enable family safe only playback"
								on:change={(event) => familySafeOnly.set(event.detail)}
							/>
						</div>
					</div>
				</div>
				<div class="mt-6">
					<p class="mb-2 text-sm text-muted-foreground">{m.settings_install()}</p>
					<button
						onclick={openPwaInstallPrompt}
						class="group relative flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-background/80 p-3 text-sm text-muted-foreground transition hover:-translate-y-0.5 hover:bg-muted/70 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
					>
						<span class="font-medium transition-colors group-hover:text-foreground"
							>{m.settings_install_cta()}</span
						>
						<span class="text-xs text-muted-foreground">PWA</span>
					</button>
				</div>
				<!-- Project Links -->
				<div class="mt-6">
					<p class="mb-2 text-sm text-muted-foreground">{m.settings_links()}</p>
					<div class="flex flex-col gap-2">
						<a
							href={withUtm('https://github.com/m-a-x-s-e-e-l-i-g/jumpflix.tv')}
							target="_blank"
							rel="noopener noreferrer"
							class="group relative flex items-center gap-3 rounded-xl border border-border bg-background/80 p-3 text-sm text-muted-foreground transition hover:-translate-y-0.5 hover:bg-muted/70 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
						>
							<GithubIcon class="size-4" />
							<span class="font-medium transition-colors group-hover:text-foreground">GitHub</span>
						</a>
						<a
							href={withUtm('https://pkfr.nl')}
							target="_blank"
							rel="noopener noreferrer"
							class="group relative flex items-center gap-3 rounded-xl border border-border bg-background/80 p-3 text-sm text-muted-foreground transition hover:-translate-y-0.5 hover:bg-muted/70 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
						>
							<GlobeIcon class="size-4" />
							<span class="font-medium transition-colors group-hover:text-foreground"
								>pkfr.nl — Dutch Parkour Community</span
							>
						</a>
						<a
							href={withUtm('https://maxmade.nl')}
							target="_blank"
							rel="noopener noreferrer"
							class="group relative flex items-center gap-3 rounded-xl border border-border bg-background/80 p-3 text-sm text-muted-foreground transition hover:-translate-y-0.5 hover:bg-muted/70 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
						>
							<GlobeIcon class="size-4" />
							<span class="font-medium transition-colors group-hover:text-foreground"
								>maxmade.nl — Max Seelig's Portfolio</span
							>
						</a>
					</div>
				</div>
			</div>

			<!-- Bottom Credits Footer -->
			<div
				class="flex items-center justify-between gap-3 border-t border-border bg-background/95 p-4 text-xs text-muted-foreground md:justify-end"
			>
				<a
					href={withUtm('https://maxmade.nl')}
					target="_blank"
					rel="noopener noreferrer"
					title="MAXmade - Max Seelig"
					class="flex items-center gap-2"
				>
					<img src="/images/logo-MAXmade-dark.svg" alt="MAXmade - Max Seelig" class="h-5 w-auto" />
				</a>
			</div>
		</SheetContent>
	</SheetRoot>
	{/if}

	{#key currentLocale}
		<!-- Persist TvPage across route changes; children still render for head/meta in pages -->
		{#if page.error}
			{@render children?.()}
		{:else if isAdminRoute || isStatsRoute || isMemberRoute || isAboutRoute || isCostsRoute || isLegalRoute || isVideoMapRoute || isAutoplayRoute || isSubmissionsRoute}
			{@render children?.()}
		{:else}
			<TvPage
				content={page.data.content ?? []}
				initialItem={page.data.item ?? null}
				initialEpisodeNumber={page.data.initialEpisodeNumber ?? null}
				initialSeasonNumber={page.data.initialSeasonNumber ?? null}
			>
				{@render children?.()}
			</TvPage>
		{/if}
	{/key}

	{#if deLocalizeUrl(page.url.href).pathname === '/' && !page.error}
		<footer class="border-t border-border/60 px-4 py-4 text-center text-[11px] text-muted-foreground/80">
			<p class="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
				<span>Made by</span>
				<a
					href={withUtm('https://instagram.com/the.maxest')}
					target="_blank"
					rel="noopener noreferrer"
					class="transition hover:text-foreground"
				>
					Max Seelig (@the.maxest)
				</a>
				<span aria-hidden="true">·</span>
				<a
					href={withUtm('https://maxmade.nl')}
					target="_blank"
					rel="noopener noreferrer"
					title="MAXmade - Max Seelig"
					class="inline-flex items-center opacity-90 transition hover:opacity-100"
				>
					<img src="/images/logo-MAXmade-dark.svg" alt="MAXmade" class="h-4 w-auto opacity-50 transition hover:opacity-100" />
				</a>
				<span aria-hidden="true">·</span>
				<span>This site is powered by</span>
				<a
					href={withUtm('https://www.netlify.com/')}
					target="_blank"
					rel="noopener noreferrer"
					class="transition hover:text-foreground"
				>
					Netlify
				</a>
				<span aria-hidden="true">·</span>
				<a href="/privacy-policy" class="transition hover:text-foreground">Privacy</a>
				<span aria-hidden="true">·</span>
				<a href="/terms-of-service" class="transition hover:text-foreground">Terms</a>
			</p>
		</footer>
	{/if}

	{#if isNavigatingToStats}
		<div class="pointer-events-none fixed inset-0 z-50 flex items-start justify-center pt-28">
			<div
				role="status"
				aria-live="polite"
				class="inline-flex items-center gap-3 rounded-xl border border-border bg-background/90 px-4 py-3 text-sm text-muted-foreground shadow-sm"
			>
				<LoaderIcon class="size-5 animate-spin" />
				<span>Loading stats…</span>
			</div>
		</div>
	{/if}

	{#if activeXPopReward}
		{#key activeXPopReward.id}
			<div
				class="xpop-reward-layer"
				aria-hidden="true"
				class:xpop-reduced={reduceMotion}
			>
				<div class="xpop-reward-cluster">
					<div class="xpop-reward-burst">
						{#each activeXPopReward.particles as particle (particle.id)}
							<img
								src="/images/popcorn.svg"
								alt=""
								class="xpop-particle"
								class:xpop-particle-float={particle.variant === 'float'}
								style:left={`${particle.left}%`}
								style:top={`${particle.top}%`}
								style:width={`${particle.size}px`}
								style:height={`${particle.size}px`}
								style:opacity={particle.opacity}
								style={`--xpop-drift-x:${particle.driftX}px; --xpop-drift-y:${particle.driftY}px; --xpop-rotate:${particle.rotate}deg; --xpop-duration:${particle.duration}ms; --xpop-delay:${particle.delay}ms;`}
								decoding="async"
								draggable="false"
							/>
						{/each}
					</div>

					<div class="xpop-reward-card">
						<div class="xpop-reward-amount-row">
							<span class="xpop-reward-amount">+{activeXPopReward.amount}</span>
							<XPopMark
								text="XPop"
								class="xpop-reward-mark"
								iconClass="h-5 w-5"
								textClass="text-[11px] font-semibold tracking-[0.14em] text-white/70"
								overlayClass="text-[8px]"
							/>
						</div>
					</div>
				</div>
			</div>
		{/key}
	{/if}

	<!-- Global toast container -->
	<Toaster richColors position="bottom-center" theme="dark" />

	<!-- Global PWA install prompt (manual trigger only) -->
	<PWAInstallPrompt autoOpen={false} />
</div>

<style>
	.navigation-loading {
		position: fixed;
		z-index: calc(var(--z-index-settings) + 1);
		top: 0;
		right: 0;
		left: 0;
		height: 3px;
		pointer-events: none;
		overflow: hidden;
		background: color-mix(in oklch, var(--primary) 16%, transparent);
		animation: navigationLoadingEnter 160ms ease-out both;
	}

	.navigation-loading__bar {
		position: absolute;
		top: 0;
		bottom: 0;
		left: -35%;
		width: 35%;
		background: var(--primary);
		box-shadow: 0 0 16px color-mix(in oklch, var(--primary) 75%, transparent);
		animation: navigationLoadingSweep 1050ms cubic-bezier(0.16, 1, 0.3, 1) infinite;
	}

	@keyframes navigationLoadingEnter {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes navigationLoadingSweep {
		from {
			transform: translate3d(0, 0, 0);
		}
		to {
			transform: translate3d(385%, 0, 0);
		}
	}

	.popcorn-layer {
		position: fixed;
		inset: 0;
		pointer-events: none;
		overflow: hidden;
		mix-blend-mode: soft-light;
		mask-image: radial-gradient(
			circle at center,
			rgba(0, 0, 0, 1) 0%,
			rgba(0, 0, 0, 0.7) 40%,
			rgba(0, 0, 0, 0.25) 60%,
			rgba(0, 0, 0, 0) 80%
		);
		-webkit-mask-image: radial-gradient(
			circle at center,
			rgba(0, 0, 0, 1) 0%,
			rgba(0, 0, 0, 0.7) 40%,
			rgba(0, 0, 0, 0.25) 60%,
			rgba(0, 0, 0, 0) 80%
		);
		contain: layout paint;
		backface-visibility: hidden;
		opacity: 1;
		visibility: visible;
		transition:
			opacity 220ms ease-in-out,
			visibility 0s linear 0s;
	}

	.popcorn-layer.popcorn-hidden {
		opacity: 0;
		visibility: hidden;
		transition:
			opacity 220ms ease-in-out,
			visibility 0s linear 220ms;
	}

	:global(body.hide-popcorn .popcorn-layer) {
		opacity: 0;
		visibility: hidden;
		transition:
			opacity 220ms ease-in-out,
			visibility 0s linear 220ms;
	}

	.popcorn-item {
		position: absolute;
		will-change: transform;
		transform-origin: center;
	}

	.popcorn-bob {
		display: flex;
		width: 100%;
		height: 100%;
		align-items: center;
		justify-content: center;
		animation: popcornFloat var(--popcorn-duration, 24s) ease-in-out infinite;
		animation-delay: var(--popcorn-delay, 0s);
		will-change: transform;
	}

	.popcorn-bob img {
		filter: drop-shadow(0 14px 24px rgba(10, 13, 24, 0.24));
		user-select: none;
	}

	@keyframes popcornFloat {
		0% {
			transform: translate3d(0, 0, 0);
		}

		50% {
			transform: translate3d(var(--popcorn-sway, 18px), -18px, 0);
		}

		100% {
			transform: translate3d(0, 0, 0);
		}
	}

	@media (max-width: 768px) {
		.popcorn-bob img {
			filter: drop-shadow(0 8px 16px rgba(10, 13, 24, 0.2));
		}
	}

	.xpop-reward-layer {
		position: fixed;
		inset: 0;
		z-index: calc(var(--z-index-settings) + 20);
		display: flex;
		justify-content: flex-end;
		align-items: flex-start;
		padding: 4.25rem 1rem 0;
		pointer-events: none;
	}

	.xpop-reward-cluster {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: flex-end;
	}

	.xpop-reward-burst {
		position: absolute;
		top: -2.2rem;
		right: -0.35rem;
		bottom: -2.2rem;
		left: -10rem;
		overflow: visible;
	}

	.xpop-particle {
		position: absolute;
		filter: drop-shadow(0 8px 12px rgba(15, 23, 42, 0.22));
		opacity: 0;
		transform: translate3d(0, 0, 0) scale(0.5) rotate(0deg);
		animation: xpopParticle var(--xpop-duration) cubic-bezier(0.22, 1, 0.36, 1) forwards;
		animation-delay: var(--xpop-delay);
		transform-origin: center;
		will-change: transform, opacity;
	}

	.xpop-particle-float {
		filter: drop-shadow(0 6px 10px rgba(15, 23, 42, 0.14));
		animation-name: xpopParticleFloat;
	}

	.xpop-reward-card {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.55rem 0.75rem;
		border: 1px solid rgba(255, 243, 221, 0.08);
		border-radius: 999px;
		background:
			linear-gradient(180deg, rgba(44, 14, 10, 0.72), rgba(23, 9, 8, 0.74));
		box-shadow:
			0 12px 24px -18px rgba(0, 0, 0, 0.72),
			inset 0 1px 0 rgba(255, 244, 226, 0.04);
		backdrop-filter: blur(8px);
		transform: translate3d(0, -4px, 0) scale(0.96);
		opacity: 0;
		animation: xpopCard 1100ms cubic-bezier(0.16, 1, 0.3, 1) both;
		overflow: hidden;
	}

	.xpop-reward-card::after {
		content: '';
		position: absolute;
		inset: -1px;
		border-radius: inherit;
		background: linear-gradient(120deg, transparent 22%, rgba(255, 236, 204, 0.22), transparent 64%);
		opacity: 0;
		transform: translateX(-55%);
		animation: xpopSheen 900ms cubic-bezier(0.16, 1, 0.3, 1) 120ms both;
	}

	.xpop-reward-amount-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.xpop-reward-amount {
		font-size: clamp(1rem, 2vw, 1.2rem);
		line-height: 1;
		font-weight: 800;
		letter-spacing: -0.03em;
		color: rgba(255, 244, 228, 0.88);
	}

	.xpop-reward-mark {
		padding: 0.22rem 0.45rem;
		border-radius: 999px;
		background: rgba(255, 237, 209, 0.05);
		border: 1px solid rgba(255, 237, 209, 0.08);
	}

	.xpop-reduced .xpop-reward-card,
	.xpop-reduced .xpop-particle {
		animation-duration: 650ms;
	}

	.xpop-reduced .xpop-particle {
		display: none;
	}

	@keyframes xpopCard {
		0% {
			opacity: 0;
			transform: translate3d(0, -8px, 0) scale(0.94);
		}

		18% {
			opacity: 1;
			transform: translate3d(0, 0, 0) scale(1);
		}

		76% {
			opacity: 1;
			transform: translate3d(0, 0, 0) scale(1);
		}

		100% {
			opacity: 0;
			transform: translate3d(0, -6px, 0) scale(0.98);
		}
	}

	@keyframes xpopParticle {
		0% {
			opacity: 0;
			transform: translate3d(0, 0, 0) scale(0.42) rotate(0deg);
		}

		12% {
			opacity: 1;
		}

		46% {
			opacity: 0.88;
			transform: translate3d(calc(var(--xpop-drift-x) * 0.58), calc(var(--xpop-drift-y) * 0.62), 0)
				scale(0.96) rotate(calc(var(--xpop-rotate) * 0.7));
		}

		100% {
			opacity: 0;
			transform: translate3d(var(--xpop-drift-x), var(--xpop-drift-y), 0) scale(0.92)
				rotate(var(--xpop-rotate));
		}
	}

	@keyframes xpopParticleFloat {
		0% {
			opacity: 0;
			transform: translate3d(0, 0, 0) scale(0.45) rotate(0deg);
		}

		20% {
			opacity: 0.85;
		}

		50% {
			opacity: 0.6;
			transform: translate3d(calc(var(--xpop-drift-x) * 0.45), calc(var(--xpop-drift-y) * 0.5), 0)
				scale(0.86) rotate(calc(var(--xpop-rotate) * 0.5));
		}

		100% {
			opacity: 0;
			transform: translate3d(var(--xpop-drift-x), var(--xpop-drift-y), 0) scale(0.82)
				rotate(calc(var(--xpop-rotate) * 0.78));
		}
	}

	@keyframes xpopSheen {
		0% {
			opacity: 0;
			transform: translateX(-55%);
		}

		35% {
			opacity: 0.85;
		}

		100% {
			opacity: 0;
			transform: translateX(65%);
		}
	}

	@media (max-width: 640px) {
		.xpop-reward-layer {
			padding-top: 4rem;
			padding-right: 0.75rem;
		}

		.xpop-reward-burst {
			left: -7rem;
		}

		.xpop-reward-card {
			padding-inline: 0.65rem;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.navigation-loading {
			animation: none;
		}

		.navigation-loading__bar {
			left: 0;
			width: 100%;
			animation: none;
		}
		.popcorn-layer,
		.popcorn-item {
			transform: none !important;
		}

		.popcorn-bob {
			animation: none !important;
			transform: none !important;
		}

		.popcorn-layer {
			opacity: 0;
			visibility: hidden;
		}

		.xpop-reward-card,
		.xpop-particle {
			animation-duration: 0.01ms !important;
			animation-iteration-count: 1 !important;
		}

		.xpop-particle {
			display: none;
		}
	}
</style>
