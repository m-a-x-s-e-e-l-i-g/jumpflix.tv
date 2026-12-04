<script lang="ts">
	import { toStore } from 'svelte/store';
	import type { ContentItem, ContentWarning, Episode, Movie } from './types';
	import { isContentUnavailable, isInlinePlayable } from './utils';
	import { getUrlForItem, getEpisodeUrl } from './slug';
	import { browser } from '$app/env';
	import CatalogImage from './CatalogImage.svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { toast } from 'svelte-sonner';
	import * as Select from '$lib/components/ui/select/index.js';
	import Link2Icon from '@lucide/svelte/icons/link-2';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import CheckIcon from '@lucide/svelte/icons/check';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import BookmarkPlusIcon from '@lucide/svelte/icons/bookmark-plus';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import * as m from '$lib/paraglide/messages';
	import { fade } from 'svelte/transition';
	import { decode } from 'html-entities';
	import {
		familySafeOnly,
		showPlayer,
		selectEpisode as updateSelectedEpisode
	} from '$lib/tv/store';
	import Tracklist from '$lib/tv/Tracklist.svelte';
	import { getProviderLink, type ProviderLink } from '$lib/tv/provider-links';
	import { withUtm } from '$lib/utils';
	import {
		flushWatchHistoryNow,
		PROGRESS_CHANGE_EVENT,
		setWatchedStatus,
		watchHistoryVersion
	} from '$lib/tv/watchHistory';
	import type { WatchProgress } from '$lib/tv/watchHistory';
	import { onMount, tick } from 'svelte';
	import { user as authUser } from '$lib/stores/authStore';
	import BangerMeter from '$lib/components/Bangerometer.svelte';
	import {
		deleteReview,
		fetchMediaReviews,
		fetchUserReview,
		upsertReview,
		type ReviewRow
	} from '$lib/reviews';
	import {
		applyRatingEventUpdate,
		buildBaseId,
		buildWatchProgressMap,
		fetchRatings,
		getEpisodeWatchProgress as resolveEpisodeWatchProgress,
		getInitialRatingsSummary,
		getPreferredMovieProgressId,
		getWatchProgressForSelection,
		removeRating,
		updateRating
	} from '$lib/tv/details-helpers';
	import AuthDialog from '$lib/components/AuthDialog.svelte';
	import SaveTitlePicker from '$lib/components/SaveTitlePicker.svelte';
	import { getPublicUserName, getPublicUserNameOrFallback } from '$lib/utils';
	import { slugify } from '$lib/tv/slug';
	import FacetChips from '$lib/components/FacetChips.svelte';
	import SpotChaptersMapPanel from '$lib/tv/SpotChaptersMapPanel.svelte';
	import ContentWarningIcon from '$lib/components/ContentWarningIcon.svelte';
	import * as Tooltip from '$lib/components/ui/tooltip';
	import { CONTENT_WARNING_DESCRIPTIONS, CONTENT_WARNING_LABELS } from '$lib/tv/facet-options';
	import {
		dispatchRatingUpdated,
		RATING_UPDATED_EVENT,
		type RatingUpdatedDetail
	} from '$lib/rating-events';
	import {
		dispatchReviewDeleted,
		dispatchReviewUpdated,
		REVIEW_DELETED_EVENT,
		type ReviewDeletedDetail,
		REVIEW_UPDATED_EVENT,
		type ReviewUpdatedDetail
	} from '$lib/review-events';
	import { isFamilySafeContent } from '$lib/tv/utils';
	import { dispatchXPopAwarded } from '$lib/xpop-events';
	import { isBunnyExclusiveMovie } from '$lib/tv/playback-source';

	let isAuthenticated = false;

	$: isAuthenticated = Boolean($authUser);

	// Rating state
	let currentUserRating: number | null = null;
	let ratingsSummary: { averageRating: number; ratingCount: number } | null = null;
	let showAuthDialog = false;
	let saveTitleOpen = false;

	// Reviews state
	let reviews: ReviewRow[] = [];
	let reviewsLoading = false;
	let reviewsError: string | null = null;

	let reviewComposerOpen = false;
	let myReviewText = '';
	let myReviewId: number | null = null;
	let myReviewSaving = false;
	let myReviewError: string | null = null;
	let reviewTextareaEl: HTMLTextAreaElement | null = null;

	let reviewsRequestToken = 0;
	let spotChaptersRequestToken = 0;

	type SpotInfo = { id: string; name: string; lat: number; lng: number };
	type SpotChapter = {
		suggestionId: number;
		spotId: string;
		startSeconds: number;
		endSeconds: number;
		startTimecode?: string | null;
		endTimecode?: string | null;
		spot?: SpotInfo | null;
	};

	let spotChapters: SpotChapter[] = [];
	let spotChaptersLoading = false;
	let spotChaptersError: string | null = null;
	let spotChaptersMediaId: number | null = null;
	let spotChaptersPlaybackKey: string | null = null;
	let spotChaptersMediaType: 'movie' | 'series' | null = null;
	let familySafeOnlyEnabled = false;
	let availabilitySaving = false;
	$: familySafeOnlyEnabled = $familySafeOnly;
	$: contentUnavailable = isContentUnavailable(selected);

	function buildSeriesEpisodePlaybackKey(seriesId: number, episodeId: string): string {
		return `series:${seriesId}:ep:${episodeId}`;
	}

	async function loadSpotChaptersForMovie(mediaId: number) {
		if (!browser) return;
		const token = ++spotChaptersRequestToken;
		spotChaptersLoading = true;
		spotChaptersError = null;
		try {
			const url = new URL('/api/spot-chapters', window.location.origin);
			url.searchParams.set('mediaId', String(mediaId));
			url.searchParams.set('mediaType', 'movie');
			const res = await fetch(url.toString(), { cache: 'no-store' });
			const data = await res.json().catch(() => null);
			if (token !== spotChaptersRequestToken) return;
			if (!res.ok) {
				const message = (data as any)?.error;
				throw new Error(message || `Failed to load spot chapters (HTTP ${res.status})`);
			}
			const chapters = Array.isArray(data?.chapters) ? (data.chapters as SpotChapter[]) : [];
			spotChapters = [...chapters].sort(
				(a, b) =>
					Number(a?.startSeconds ?? 0) - Number(b?.startSeconds ?? 0) ||
					Number(a?.endSeconds ?? 0) - Number(b?.endSeconds ?? 0)
			);
		} catch (err: any) {
			if (token !== spotChaptersRequestToken) return;
			spotChapters = [];
			spotChaptersError = err?.message || 'Failed to load spot chapters';
		} finally {
			if (token !== spotChaptersRequestToken) return;
			spotChaptersLoading = false;
		}
	}

	async function loadSpotChaptersForSeriesEpisode(mediaId: number, playbackKey: string) {
		if (!browser) return;
		const token = ++spotChaptersRequestToken;
		spotChaptersLoading = true;
		spotChaptersError = null;
		try {
			const url = new URL('/api/spot-chapters', window.location.origin);
			url.searchParams.set('mediaId', String(mediaId));
			url.searchParams.set('mediaType', 'series');
			url.searchParams.set('playbackKey', playbackKey);
			const res = await fetch(url.toString(), { cache: 'no-store' });
			const data = await res.json().catch(() => null);
			if (token !== spotChaptersRequestToken) return;
			if (!res.ok) {
				const message = (data as any)?.error;
				throw new Error(message || `Failed to load spot chapters (HTTP ${res.status})`);
			}
			const chapters = Array.isArray(data?.chapters) ? (data.chapters as SpotChapter[]) : [];
			spotChapters = [...chapters].sort(
				(a, b) =>
					Number(a?.startSeconds ?? 0) - Number(b?.startSeconds ?? 0) ||
					Number(a?.endSeconds ?? 0) - Number(b?.endSeconds ?? 0)
			);
		} catch (err: any) {
			if (token !== spotChaptersRequestToken) return;
			spotChapters = [];
			spotChaptersError = err?.message || 'Failed to load spot chapters';
		} finally {
			if (token !== spotChaptersRequestToken) return;
			spotChaptersLoading = false;
		}
	}

	const pageData = toStore(() => page.data);
	const pageUrl = toStore(() => page.url);
	$: saveEpisode = selected?.type === 'series' &&
		typeof $pageData.initialSeasonNumber === 'number' &&
		typeof $pageData.initialEpisodeNumber === 'number'
			? { season: $pageData.initialSeasonNumber, number: $pageData.initialEpisodeNumber }
			: null;

	export let selected: ContentItem | null;
	export let openContent: (c: ContentItem) => void;
	export let openExternal: (c: ContentItem) => void;
	export let initialSeason: number | undefined;
	// Callback to play a specific episode (id, title)
	export let onOpenEpisode: (
		videoId: string,
		title: string,
		episodeNumber?: number,
		seasonNumber?: number
	) => void;
	// Select an episode without playing
	export let onSelectEpisode: (
		videoId: string,
		title: string,
		episodeNumber?: number,
		seasonNumber?: number
	) => void;
	// Currently selected episode (for highlighting)
	export let selectedEpisode: Episode | null = null;
	export let ratingRefreshToken = 0;

	// UI state for expanding long name lists
	let showAllCreators = false;
	let showAllStarring = false;
	const MAX_NAMES = 8; // number of names to show before collapsing

	// Helper to check if an episode can be played inline (has a valid YouTube video ID)
	function isEpisodePlayable(episode: Episode | null): boolean {
		if (!episode || !episode.id) return false;
		// YouTube video IDs are 11 characters, alphanumeric + dash/underscore
		// If the ID doesn't match this pattern, it's likely a database ID, not a video ID
		return /^[A-Za-z0-9_-]{11}$/.test(episode.id);
	}

	// Watch progress tracking
	let watchProgress: { percent: number; isWatched: boolean; position: number } | null = null;
	let watchProgressMap: Map<string, WatchProgress> = new Map();

	$: if (browser) {
		// React to watch-history cache updates even if we missed the window event
		// during initial load.
		$watchHistoryVersion;
		selected;
		selectedEpisode;
		getWatchProgressForSelected();
	}

	let playObserverEl: HTMLElement | null = null;
	let playObserver: IntersectionObserver | null = null;
	let showStickyPlay = false;
	let isSmallScreen = false;
	let regeneratingPoster = false;
	let posterOverrideUrl: string | null = null;
	let posterRefreshVersion = 0;
	let lastPosterSelectionKey = '';

	function setupStickyPlayObserver() {
		if (!browser) return;
		playObserver?.disconnect();
		playObserver = null;

		if (!isSmallScreen || !playObserverEl) {
			showStickyPlay = false;
			return;
		}

		playObserver = new IntersectionObserver(
			([entry]) => {
				// Show the fixed button only after the original scrolls out of view.
				showStickyPlay = !entry.isIntersecting;
			},
			{ threshold: 0.01 }
		);
		playObserver.observe(playObserverEl);
	}

	function appendCacheBust(url: string, version: number): string {
		if (!version) return url;
		return `${url}${url.includes('?') ? '&' : '?'}v=${version}`;
	}

	$: movieForPoster = selected?.type === 'movie' ? (selected as Movie) : null;
	$: posterSelectionKey = selected
		? `${selected.type}:${selected.id}:${selected.thumbnail ?? ''}`
		: '';
	$: if (posterSelectionKey !== lastPosterSelectionKey) {
		lastPosterSelectionKey = posterSelectionKey;
		posterOverrideUrl = null;
		posterRefreshVersion = 0;
		regeneratingPoster = false;
	}
	$: isLocalPosterRegenerationEnabled = Boolean(
		browser &&
			$pageData?.isAdmin === true &&
			window.location.hostname === 'localhost' &&
			movieForPoster?.slug?.trim() &&
			movieForPoster?.videoId?.trim()
	);
	$: resolvedPosterUrl = posterOverrideUrl ?? selected?.thumbnail ?? '';
	$: displayPosterUrl = resolvedPosterUrl
		? appendCacheBust(resolvedPosterUrl, posterRefreshVersion)
		: '';

	async function regeneratePoster() {
		if (!movieForPoster || regeneratingPoster) return;

		regeneratingPoster = true;

		try {
			const res = await fetch('/api/admin/generate-poster', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					videoId: movieForPoster.videoId?.trim(),
					slug: movieForPoster.slug.trim(),
					title: movieForPoster.title.trim(),
					includeTitle: false
				})
			});

			if (!res.ok) {
				const body: unknown = await res.json().catch(() => ({}));
				const message =
					body !== null && typeof body === 'object' && 'message' in body
						? String((body as { message: unknown }).message)
						: '';
				throw new Error(message || `HTTP ${res.status}`);
			}

			const data = (await res.json()) as { posterUrl?: string };
			posterOverrideUrl = data.posterUrl?.trim() || movieForPoster.thumbnail || null;
			posterRefreshVersion = Date.now();
			toast.success('Poster regenerated');
		} catch (err: unknown) {
			toast.error(err instanceof Error ? err.message : 'Failed to regenerate poster');
		} finally {
			regeneratingPoster = false;
		}
	}

	async function updateAvailabilityStatus(nextStatus: 'available' | 'unavailable') {
		if (!selected || availabilitySaving) return;

		availabilitySaving = true;

		try {
			const res = await fetch('/api/admin/content-availability', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					mediaId: selected.id,
					availabilityStatus: nextStatus
				})
			});

			if (!res.ok) {
				const body: unknown = await res.json().catch(() => ({}));
				const message =
					body !== null && typeof body === 'object' && 'message' in body
						? String((body as { message: unknown }).message)
						: '';
				throw new Error(message || `HTTP ${res.status}`);
			}

			selected = { ...selected, availabilityStatus: nextStatus };
			await invalidateAll();
			toast.success(nextStatus === 'unavailable' ? 'Marked unavailable' : 'Marked available');
		} catch (err: unknown) {
			toast.error(err instanceof Error ? err.message : 'Failed to update availability');
		} finally {
			availabilitySaving = false;
		}
	}

	$: if (browser) {
		// Re-evaluate when mobile breakpoint or target element changes.
		isSmallScreen;
		playObserverEl;
		setupStickyPlayObserver();
	}

	function handlePlayClick() {
		if (!selected) return;
		if (familySafeOnlyEnabled && !isFamilySafeContent(selected)) {
			if (browser) {
				console.warn('[TvDetailsContent] play blocked: family-safe-only', {
					id: selected.id,
					type: selected.type
				});
			}
			return;
		}

		if (selected?.type === 'series' && !selectedEpisode) {
			// No episode selected/available: open series external source if present.
			if (seriesExternalSourceUrl && browser) {
				console.warn('[TvDetailsContent] play route: series-external-source', {
					id: selected.id,
					url: seriesExternalSourceUrl
				});
				window.open(withUtm(seriesExternalSourceUrl), '_blank', 'noopener');
			}
			return;
		}

		if (selected?.type === 'series' && selectedEpisode) {
			// Check if episode can be played inline (has valid YouTube video ID)
			const canPlayInline = isEpisodePlayable(selectedEpisode);

			if (canPlayInline) {
				// Episode has valid YouTube video ID - play it
				if (browser) {
					console.warn('[TvDetailsContent] play route: series-episode-inline', {
						id: selected.id,
						episodeId: selectedEpisode.id
					});
				}
				onOpenEpisode(
					selectedEpisode.id,
					decode(selectedEpisode.title),
					selectedEpisode.position || 1,
					selectedSeasonNum
				);
				return;
			}

			// Episode cannot be played inline - try to open external URL
			const externalUrl =
				selectedEpisode.externalUrl || selected.externalUrl || seriesExternalSourceUrl;
			if (externalUrl && browser) {
				console.warn('[TvDetailsContent] play route: series-episode-external', {
					id: selected.id,
					episodeId: selectedEpisode.id,
					url: externalUrl
				});
				window.open(withUtm(externalUrl), '_blank', 'noopener');
				return;
			}

			// Neither playable inline nor has external URL - do nothing
			if (browser) {
				console.warn('[TvDetailsContent] play blocked: no-episode-player-source', {
					id: selected.id,
					episodeId: selectedEpisode.id
				});
			}
			return;
		}

		if (isInlinePlayable(selected)) {
			if (browser) {
				console.warn('[TvDetailsContent] play route: inline-content', {
					id: selected.id,
					type: selected.type
				});
			}
			openContent(selected);
		} else if (selected?.externalUrl) {
			if (browser) {
				console.warn('[TvDetailsContent] play route: external-content', {
					id: selected.id,
					type: selected.type,
					url: selected.externalUrl
				});
			}
			openExternal(selected);
		} else if ((selected as any)?.trakt && browser) {
			console.warn('[TvDetailsContent] play route: trakt-fallback', {
				id: selected.id,
				type: selected.type,
				url: (selected as any).trakt
			});
			window.open(withUtm((selected as any).trakt), '_blank', 'noopener');
		}
	}

	function getWatchProgressForSelected(): void {
		if (!browser || !selected) {
			watchProgress = null;
			watchProgressMap = new Map();
			return;
		}
		watchProgressMap = buildWatchProgressMap(browser);
		watchProgress = getWatchProgressForSelection({ selected, selectedEpisode, watchProgressMap });
	}

	function getEpisodeWatchProgress(
		episodeId: string,
		map: Map<string, WatchProgress> = watchProgressMap
	): { isWatched: boolean; percent: number } | null {
		return resolveEpisodeWatchProgress({
			browser,
			selected,
			episodeId,
			watchProgressMap: map
		});
	}

	function toggleEpisodeWatchedStatus(episodeId: string, event: Event) {
		event.stopPropagation(); // Prevent episode selection
		if (!browser || !selected || selected.type !== 'series' || !isAuthenticated) return;
		const baseId = buildBaseId(selected);
		if (!baseId) return;

		const fullId = `${baseId}:ep:${episodeId}`;
		const currentProgress = getEpisodeWatchProgress(episodeId, watchProgressMap);
		const newStatus = !currentProgress?.isWatched;

		setWatchedStatus(fullId, 'episode', newStatus);
		void flushWatchHistoryNow();

		watchProgressMap = buildWatchProgressMap(browser);
		watchProgress = getWatchProgressForSelection({ selected, selectedEpisode, watchProgressMap });

		// Force reactivity by creating a new episodes array reference
		episodes = [...episodes];

		toast.success(newStatus ? 'Episode marked as watched' : 'Episode marked as unwatched');
	}

	function toggleWatchedStatus() {
		if (!browser || !selected || selected.type !== 'movie' || !isAuthenticated) return;
		const preferredId = getPreferredMovieProgressId(selected);
		if (!preferredId) return;

		const newStatus = !watchProgress?.isWatched;
		setWatchedStatus(preferredId, 'movie', newStatus);
		void flushWatchHistoryNow();
		toast.success(newStatus ? 'Marked as watched' : 'Marked as unwatched');
	}

	onMount(() => {
		let mql: MediaQueryList | null = null;
		let mqlHandler: (() => void) | null = null;

		if (browser) {
			mql = window.matchMedia('(max-width: 640px)');
			const applyMatch = () => {
				isSmallScreen = mql?.matches ?? false;
			};
			applyMatch();
			mqlHandler = () => applyMatch();
			mql.addEventListener('change', mqlHandler);
		}

		getWatchProgressForSelected();

		const handleProgressChange: EventListener = () => {
			getWatchProgressForSelected();
		};

		const handleRatingUpdated = (event: Event) => {
			const detail = (event as CustomEvent<RatingUpdatedDetail>).detail;
			syncRatingFromEvent(detail);
		};

		const handleReviewUpdated = (event: Event) => {
			const detail = (event as CustomEvent<ReviewUpdatedDetail>).detail;
			syncReviewFromEvent(detail);
		};

		const handleReviewDeleted = (event: Event) => {
			const detail = (event as CustomEvent<ReviewDeletedDetail>).detail;
			syncReviewDeletedEvent(detail);
		};

		window.addEventListener(PROGRESS_CHANGE_EVENT, handleProgressChange);
		window.addEventListener(RATING_UPDATED_EVENT, handleRatingUpdated as EventListener);
		window.addEventListener(REVIEW_UPDATED_EVENT, handleReviewUpdated as EventListener);
		window.addEventListener(REVIEW_DELETED_EVENT, handleReviewDeleted as EventListener);

		return () => {
			window.removeEventListener(PROGRESS_CHANGE_EVENT, handleProgressChange);
			window.removeEventListener(RATING_UPDATED_EVENT, handleRatingUpdated as EventListener);
			window.removeEventListener(REVIEW_UPDATED_EVENT, handleReviewUpdated as EventListener);
			window.removeEventListener(REVIEW_DELETED_EVENT, handleReviewDeleted as EventListener);

			playObserver?.disconnect();
			playObserver = null;

			if (mql && mqlHandler) {
				mql.removeEventListener('change', mqlHandler);
			}
		};
	});

	$: isSeriesWithoutEpisode = selected?.type === 'series' && !selectedEpisode;

	// Reset expansion state when selection changes
	$: if (selected) {
		showAllCreators = false;
		showAllStarring = false;
		// Reset user rating immediately when item changes, then load actual data
		currentUserRating = null;
		// Use the rating data already available on the content item to prevent flashing
		ratingsSummary = getInitialRatingsSummary(selected);

		// Reset reviews immediately when item changes
		reviews = [];
		reviewsLoading = false;
		reviewsError = null;
		reviewComposerOpen = false;
		myReviewText = '';
		myReviewId = null;
		myReviewSaving = false;
		myReviewError = null;

		spotChapters = [];
		spotChaptersLoading = false;
		spotChaptersError = null;
		spotChaptersMediaId = null;
		spotChaptersPlaybackKey = null;
		spotChaptersMediaType = null;
	}

	$: if (browser && selected?.type === 'movie' && selected?.id) {
		const mediaId = Number(selected.id);
		if (
			Number.isFinite(mediaId) &&
			(spotChaptersMediaId !== mediaId || spotChaptersMediaType !== 'movie')
		) {
			spotChaptersMediaId = mediaId;
			spotChaptersMediaType = 'movie';
			spotChaptersPlaybackKey = null;
			void loadSpotChaptersForMovie(mediaId);
		}
	}

	$: if (browser && selected?.type === 'series' && selected?.id && selectedEpisode?.id) {
		const mediaId = Number(selected.id);
		const episodeId = String(selectedEpisode.id ?? '').trim();
		const isPlaceholder = episodeId.startsWith('pos:');
		if (!Number.isFinite(mediaId) || !episodeId || isPlaceholder) {
			// keep previous state; selection will resolve to a real episode id shortly
		} else {
			const playbackKey = buildSeriesEpisodePlaybackKey(mediaId, episodeId);
			if (
				spotChaptersMediaType !== 'series' ||
				spotChaptersMediaId !== mediaId ||
				spotChaptersPlaybackKey !== playbackKey
			) {
				spotChaptersMediaId = mediaId;
				spotChaptersMediaType = 'series';
				spotChaptersPlaybackKey = playbackKey;
				void loadSpotChaptersForSeriesEpisode(mediaId, playbackKey);
			}
		}
	}

	$: if (browser && selected?.id) {
		void loadReviewsForSelected();
	}

	$: if (browser && selected && ratingRefreshToken >= 0) {
		void loadRatingData();
	}

	async function loadRatingData() {
		if (!selected || !browser) {
			currentUserRating = null;
			return;
		}

		try {
			const { userRating, summary } = await fetchRatings(selected.id);
			currentUserRating = userRating;
			// Update with fresh data from the server
			ratingsSummary = summary;
		} catch (error) {
			console.error('Error loading rating data:', error);
		}
	}

	async function handleRatingChange(rating: number) {
		if (!selected) return;
		const shouldAwardXPop = currentUserRating === null;
		currentUserRating = rating;
		// Refresh summary to show updated average
		const summary = await updateRating(selected.id, rating);
		ratingsSummary = summary;
		const numericId = Number(selected.id);
		if (Number.isFinite(numericId)) {
			dispatchRatingUpdated({
				mediaId: numericId,
				rating,
				averageRating: summary?.averageRating,
				ratingCount: summary?.ratingCount
			});
		}

		if (isAuthenticated) {
			await openReviewComposer();
		}

		if (shouldAwardXPop) {
			dispatchXPopAwarded('rating');
		}
	}

	async function handleRatingDelete() {
		if (!selected) return;
		const summary = await removeRating(selected.id);
		currentUserRating = null;
		ratingsSummary = summary;
		const numericId = Number(selected.id);
		if (Number.isFinite(numericId)) {
			dispatchRatingUpdated({
				mediaId: numericId,
				rating: null,
				averageRating: summary?.averageRating,
				ratingCount: summary?.ratingCount
			});
		}

		reviewComposerOpen = false;
	}

	function fmtReviewDate(value?: string | null) {
		if (!value) return '';
		try {
			return new Date(value).toLocaleDateString(undefined, {
				year: 'numeric',
				month: 'short',
				day: 'numeric'
			});
		} catch {
			return value;
		}
	}

	function deriveAuthorName() {
		const meta = ($authUser as any)?.user_metadata ?? {};

		return getPublicUserName({
			name: meta?.name || meta?.username || null,
			email: $authUser?.email ?? null
		});
	}

	function getReviewTimestamp(review: ReviewRow): number {
		const updatedAt = Date.parse(review.updated_at || review.created_at || '');
		if (Number.isFinite(updatedAt)) return updatedAt;
		const createdAt = Date.parse(review.created_at || '');
		return Number.isFinite(createdAt) ? createdAt : 0;
	}

	function mergeReview(review: ReviewRow) {
		reviews = [...reviews.filter((entry) => entry.id !== review.id), review].sort(
			(a, b) => getReviewTimestamp(b) - getReviewTimestamp(a)
		);
	}

	function removeReview(reviewId: number) {
		reviews = reviews.filter((entry) => entry.id !== reviewId);
	}

	async function loadReviewsForSelected() {
		if (!browser || !selected) return;

		const mediaId = Number(selected.id);
		if (!Number.isFinite(mediaId)) return;

		const currentRequest = ++reviewsRequestToken;
		reviewsLoading = true;
		reviewsError = null;

		try {
			const list = await fetchMediaReviews(mediaId, 25);
			if (currentRequest !== reviewsRequestToken) return;
			reviews = list;

			if (isAuthenticated && $authUser?.id) {
				const mine = await fetchUserReview(mediaId, $authUser.id);
				if (currentRequest !== reviewsRequestToken) return;
				myReviewId = mine?.id ?? null;
				myReviewText = mine?.body ?? '';
			}
		} catch (error: any) {
			if (currentRequest !== reviewsRequestToken) return;
			reviewsError = error?.message ?? 'Failed to load reviews';
			reviews = [];
		} finally {
			if (currentRequest === reviewsRequestToken) {
				reviewsLoading = false;
			}
		}
	}

	async function openReviewComposer() {
		if (!isAuthenticated || !selected) return;
		reviewComposerOpen = true;
		await tick();
		reviewTextareaEl?.focus();
	}

	async function submitMyReview() {
		if (!selected || !$authUser?.id) return;
		myReviewSaving = true;
		myReviewError = null;
		try {
			const shouldAwardXPop = myReviewId === null;
			const saved = await upsertReview({
				mediaId: selected.id,
				userId: $authUser.id,
				body: myReviewText
			});
			myReviewId = saved.id;
			myReviewText = saved.body;
			mergeReview(saved);
			dispatchReviewUpdated({
				mediaId: Number(saved.media_id),
				review: saved
			});
			if (shouldAwardXPop) {
				dispatchXPopAwarded('reviewing');
			}
			reviewComposerOpen = false;
			toast.success('Review posted');
		} catch (error: any) {
			myReviewError = error?.message ?? 'Failed to post review';
		} finally {
			myReviewSaving = false;
		}
	}

	async function handleReviewDelete(reviewId = myReviewId) {
		if (!selected || !reviewId) return;
		myReviewSaving = true;
		myReviewError = null;
		try {
			await deleteReview(reviewId);
			removeReview(reviewId);
			dispatchReviewDeleted({
				mediaId: Number(selected.id),
				reviewId,
				userId: $authUser?.id
			});
			myReviewId = null;
			myReviewText = '';
			reviewComposerOpen = false;
			toast.success('Review deleted');
		} catch (error: any) {
			myReviewError = error?.message ?? 'Failed to delete review';
		} finally {
			myReviewSaving = false;
		}
	}

	function handleAuthRequired() {
		showAuthDialog = true;
	}

	function syncRatingFromEvent(detail?: RatingUpdatedDetail) {
		if (!selected) return;
		const update = applyRatingEventUpdate(selected.id, detail);
		if (!update) return;
		currentUserRating = update.rating;
		if (update.summary) {
			ratingsSummary = update.summary;
		} else if (update.shouldReload) {
			void loadRatingData();
		}
	}

	function syncReviewFromEvent(detail?: ReviewUpdatedDetail) {
		if (!selected || !detail) return;
		const numericId = Number(selected.id);
		if (!Number.isFinite(numericId) || detail.mediaId !== numericId) return;
		mergeReview(detail.review);
		if ($authUser?.id && detail.review.user_id === $authUser.id) {
			myReviewId = detail.review.id;
			myReviewText = detail.review.body;
			myReviewError = null;
		}
	}

	function syncReviewDeletedEvent(detail?: ReviewDeletedDetail) {
		if (!selected || !detail) return;
		const numericId = Number(selected.id);
		if (!Number.isFinite(numericId) || detail.mediaId !== numericId) return;
		removeReview(detail.reviewId);
		if ($authUser?.id && detail.userId === $authUser.id) {
			myReviewId = null;
			myReviewText = '';
			myReviewError = null;
		}
	}

	// Seasons & Episodes for series
	let episodes: Episode[] = [];
	let loadingEpisodes = false;
	let selectedSeason = 1;
	let episodesListEl: HTMLUListElement | null = null;
	$: if (typeof initialSeason === 'number' && Number.isFinite(initialSeason)) {
		selectedSeason = Math.max(1, Math.floor(initialSeason));
	}
	// Always work with a numeric season internally (select returns strings)
	$: selectedSeasonNum = Number.isFinite(Number(selectedSeason))
		? Math.max(1, Number(selectedSeason))
		: 1;
	// Abort/race handling for fetches when switching series quickly
	let _episodesController: AbortController | null = null;
	let _episodesFetchVersion = 0;

	// Derive the fetch ID from selected series and season number
	let currentFetchId: string | undefined = undefined;
	$: {
		if (selected?.type === 'series') {
			const season = (selected as any).seasons?.find(
				(s: any) => s.seasonNumber === selectedSeasonNum
			);
			if (season) {
				currentFetchId = season.playlistId || (season.id ? String(season.id) : undefined);
			} else {
				currentFetchId = undefined;
			}
		} else {
			currentFetchId = undefined;
		}
	}

	$: serverEpisodes =
		selected?.type === 'series'
			? selected.seasons.find((season) => season.seasonNumber === selectedSeasonNum)?.episodes
			: undefined;
	// Route loaders provide the selected series' episodes for SSR and immediate navigation.
	// Retain the fetch fallback for catalog records that have only season summaries.
	$: if (serverEpisodes) {
		_episodesController?.abort();
		_episodesFetchVersion += 1;
		episodes = serverEpisodes;
		loadingEpisodes = false;
	} else if (browser && currentFetchId) {
		loadingEpisodes = true;
		episodes = [];
		_episodesController?.abort();
		_episodesController = new AbortController();
		const version = ++_episodesFetchVersion;
		const fetchId = currentFetchId; // Capture in closure to avoid race conditions
		// Add a client-side timeout so we don't get stuck if the upstream hangs
		const timeoutId = setTimeout(() => {
			try {
				_episodesController?.abort();
			} catch {}
		}, 10000);
		fetch(`/api/series/${encodeURIComponent(fetchId)}/episodes`, {
			signal: _episodesController.signal
		})
			.then((r) => r.json())
			.then((data) => {
				if (version === _episodesFetchVersion) {
					episodes = data.episodes || [];
				}
			})
			.catch((err) => {
				if (err?.name !== 'AbortError' && version === _episodesFetchVersion) {
					episodes = [];
				}
			})
			.finally(() => {
				clearTimeout(timeoutId);
				if (version === _episodesFetchVersion) {
					loadingEpisodes = false;
				}
			});
	} else {
		_episodesController?.abort();
		_episodesController = null;
		episodes = [];
		loadingEpisodes = false;
	}
	// Default-select first episode locally when episodes load so the base series URL stays stable.
	$: if (browser && episodes && episodes.length > 0) {
		const curId = selectedEpisode?.id ?? null;
		const exists = curId ? episodes.some((ep) => ep.id === curId) : false;
		const hasEpisodeInPath =
			$pageUrl.pathname.includes('/seasons/') && $pageUrl.pathname.includes('/episodes/');
		const hydrateEpisode = (ep: Episode) => ({
			...ep,
			title: ep.title ? decode(ep.title) : `Episode ${ep.position ?? ''}`.trim()
		});

		if (!curId && !hasEpisodeInPath) {
			// Base series URL without an explicit episode should not auto-select.
		} else if (!curId) {
			updateSelectedEpisode(hydrateEpisode(episodes[0]));
		} else if (curId.startsWith?.('pos:')) {
			const pos = Number(curId.split(':')[1] || '1');
			const found = episodes.find((ep) => (ep.position || 0) === pos) || episodes[0];
			updateSelectedEpisode(hydrateEpisode(found));
		} else if (!exists) {
			updateSelectedEpisode(hydrateEpisode(episodes[0]));
		} else if (curId) {
			const match = episodes.find((ep) => ep.id === curId);
			if (match) {
				updateSelectedEpisode(hydrateEpisode(match));
			}
		}
	}

	async function copyLink() {
		if (!selected) return;
		let path = getUrlForItem(selected);
		// Prefer pretty episode URL when possible; fallback to ?ep=<id>
		if (selected.type === 'series' && selectedEpisode?.id) {
			const epNum =
				selectedEpisode.position && Number.isFinite(selectedEpisode.position)
					? Math.max(1, Math.floor(selectedEpisode.position))
					: null;
			if (epNum)
				path = getEpisodeUrl(selected as any, {
					episodeNumber: epNum,
					seasonNumber: selectedSeason
				});
			else {
				const params = new URLSearchParams();
				params.set('ep', selectedEpisode.id);
				path = `${path}?${params.toString()}`;
			}
		}
		const url = browser ? new URL(path, window.location.origin).toString() : path;
		try {
			if (navigator?.clipboard?.writeText) {
				await navigator.clipboard.writeText(url);
			} else {
				// Fallback: temporary input selection
				const el = document.createElement('textarea');
				el.value = url;
				el.setAttribute('readonly', '');
				el.style.position = 'absolute';
				el.style.left = '-9999px';
				document.body.appendChild(el);
				el.select();
				document.execCommand('copy');
				document.body.removeChild(el);
			}
			toast.message('Link copied');
		} catch (e) {
			// As a last resort, navigate to the URL (so user can copy from address bar)
			if (browser) window.history.pushState({}, '', url);
		}
	}

	let providerLink: ProviderLink | null = null;
	$: providerLink = selected ? getProviderLink(selected, selectedEpisode) : null;
	$: detailContentWarnings = ((selected?.facets?.contentWarnings ?? []) as ContentWarning[]).map(
		(key) => ({
			key,
			label: CONTENT_WARNING_LABELS[key],
			description: CONTENT_WARNING_DESCRIPTIONS[key]
		})
	);

	// Fallback external source for series when no inline player is available.
	// Prefer explicit externalUrl, then trakt metadata link.
	$: seriesExternalSourceUrl =
		selected?.type === 'series'
			? selected.externalUrl || (selected as any).trakt || undefined
			: undefined;
	$: familySafeBlocked = familySafeOnlyEnabled && selected ? !isFamilySafeContent(selected) : false;
	$: isJumpflixExclusive = selected?.type === 'movie' ? isBunnyExclusiveMovie(selected) : false;
</script>

{#if selected}
	<section
		class="detail-wrap"
		class:detail-wrap--feature={selected.type === 'movie' || selected.type === 'series'}
	>
		{#if showStickyPlay && !$showPlayer}
			<div class="detail-play-fixedbar">
				<div class="detail-play-fixedinner">
					<button
						disabled={familySafeBlocked || (isSeriesWithoutEpisode && !seriesExternalSourceUrl)}
						on:click={handlePlayClick}
						class="detail-play"
					>
						<svg class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20"
							><path d="M8 5v10l8-5-8-5z" /></svg
						>
						{#if familySafeBlocked}
							Family safe only
						{:else if selected?.type === 'series'}
							{#if selectedEpisode}
								{#if isEpisodePlayable(selectedEpisode)}
									{m.tv_playSelectedEpisode()}
								{:else if selectedEpisode.externalUrl || seriesExternalSourceUrl}
									{m.tv_watchOn()}
									{selected?.provider || ((selected as any)?.trakt ? 'Trakt' : 'External')}
								{:else}
									{m.tv_noPlayer()}
								{/if}
							{:else if seriesExternalSourceUrl}
								{m.tv_watchOn()}
								{selected?.provider || ((selected as any)?.trakt ? 'Trakt' : 'External')}
							{:else}
								{m.tv_playSeries()}
							{/if}
						{:else if isInlinePlayable(selected)}
							{m.tv_playNow()}
						{:else}
							{m.tv_watchOn()} {selected?.provider || 'External'}
						{/if}
					</button>
				</div>
			</div>
		{/if}
		<header class="detail-header">
			<div class="detail-header-top">
				<div>
					<h1 class="detail-title jf-display">{selectedEpisode?.title || selected.title}</h1>
					{#if selectedEpisode}<a href={getUrlForItem(selected)} class="detail-muted">{selected.title}</a>{/if}
					{#if isJumpflixExclusive}
						<div
							class="detail-exclusive-ribbon"
							role="note"
							aria-label="Only on JumpFlix, official archive release"
						>
							<img
								class="detail-exclusive-ribbon__icon"
								src="/images/jumpflix-exclusive.webp"
								alt=""
								aria-hidden="true"
								loading="lazy"
								decoding="async"
							/>
							<span class="detail-exclusive-ribbon__label">Only on JumpFlix</span>
							<span aria-hidden="true">•</span>
							<span>Official Archive Release</span>
						</div>
					{/if}
				</div>
			</div>

			<div class="detail-meta">
				<span class="detail-pill">
					{selected.type === 'movie' ? m.tv_pillFilm() : m.tv_pillSeries()}
				</span>
				{#if contentUnavailable}
					<span class="detail-pill detail-pill--unavailable">Unavailable</span>
				{/if}
				{#if selected.paid}
					<span class="detail-pill detail-pill--paid">Paid</span>
				{/if}
				{#if selected.type === 'movie' && (selected as any).year}
					<span>{(selected as any).year}</span>
				{/if}
				{#if selected.type === 'movie' && (selected as any).duration}
					<span>{(selected as any).duration}</span>
				{/if}
				{#if selected.type === 'series'}
					<span>
						{m.tv_episodeCount({
							count:
								typeof (selected as any).episodeCount === 'number'
									? String((selected as any).episodeCount)
									: '?'
						})}
					</span>
				{/if}
				<div class="detail-meta-actions">
					{#if (selected as any).trakt}
						<a
							href={withUtm((selected as any).trakt)}
							target="_blank"
							rel="noopener noreferrer"
							aria-label="View on Trakt"
							title="View on Trakt"
						>
							<img
								src="/icons/brand-trakt.svg"
								alt="Trakt logo"
								class="detail-icon-img"
								loading="lazy"
								decoding="async"
							/>
							<span class="sr-only">View on Trakt</span>
						</a>
					{/if}
					<button
						type="button"
						class="detail-icon"
						on:click={copyLink}
						title="Copy link"
						aria-label="Copy link"
					>
						<Link2Icon class="h-4 w-4" />
					</button>
					{#if providerLink && !familySafeBlocked}
						<a
							href={providerLink.url}
							target="_blank"
							rel="noopener noreferrer"
							class="detail-icon"
							title={providerLink.title}
							aria-label={providerLink.ariaLabel}
						>
							{#if providerLink.kind === 'youtube'}
								<span class="provider-icon provider-icon-youtube h-4 w-4" aria-hidden="true"></span>
							{:else}
								<span class="provider-icon provider-icon-vimeo h-4 w-4" aria-hidden="true"></span>
							{/if}
						</a>
					{/if}
					{#if $pageData?.isAdmin}
						<button
							type="button"
							class="detail-icon detail-icon--label"
							on:click={() =>
								updateAvailabilityStatus(contentUnavailable ? 'available' : 'unavailable')}
							disabled={availabilitySaving}
							title={contentUnavailable ? 'Mark available' : 'Mark unavailable'}
							aria-label={contentUnavailable ? 'Mark available' : 'Mark unavailable'}
						>
							{availabilitySaving
								? 'Saving…'
								: contentUnavailable
									? 'Mark available'
									: 'Mark unavailable'}
						</button>
					{/if}
					{#if detailContentWarnings.length}
						<Tooltip.Provider disableCloseOnTriggerClick={true}>
							<div class="detail-warning-list" aria-label="Content warnings">
								{#each detailContentWarnings as warning (warning.key)}
									<Tooltip.Root>
										<Tooltip.Trigger>
											<span
												class={`detail-warning-badge detail-warning-badge--${warning.key}`}
												aria-label={`${warning.label}: ${warning.description}`}
											>
												<span class="sr-only">{warning.label}</span>
												<ContentWarningIcon
													warning={warning.key}
													className="h-[0.9rem] w-[0.9rem]"
												/>
											</span>
										</Tooltip.Trigger>
										<Tooltip.Content
											class="border border-gray-700 bg-gray-900 text-white"
											arrowClasses="bg-gray-900"
										>
											{#snippet children()}
												<p class="font-medium">{warning.label}</p>
												<p class="detail-warning-tooltip-text">{warning.description}</p>
											{/snippet}
										</Tooltip.Content>
									</Tooltip.Root>
								{/each}
							</div>
						</Tooltip.Provider>
					{/if}
				</div>
			</div>
		</header>

		<div class="detail-grid">
			<aside class="detail-aside">
				<div
					class={selected.type === 'series'
						? 'detail-poster detail-poster--series'
						: 'detail-poster'}
				>
					{#if isLocalPosterRegenerationEnabled}
						<div class="detail-poster-tools">
							<button
								type="button"
								class="detail-poster-refresh"
								on:click|stopPropagation={regeneratePoster}
								disabled={regeneratingPoster}
								data-busy={regeneratingPoster}
								aria-label={regeneratingPoster ? 'Regenerating poster' : 'Regenerate poster'}
								title={regeneratingPoster ? 'Regenerating poster' : 'Regenerate poster'}
							>
								<RefreshCwIcon class="h-4 w-4" />
								<span>{regeneratingPoster ? 'Refreshing…' : 'Refresh poster'}</span>
							</button>
						</div>
					{/if}
					{#if resolvedPosterUrl}
						<CatalogImage
							src={displayPosterUrl}
							alt={selected.title}
							width={540}
							height={810}
							sizes="(max-width: 640px) 240px, 320px"
							loading="eager"
							fetchpriority="high"
							decoding="async"
						/>
					{:else}
						<div class="detail-poster-fallback"></div>
					{/if}
				</div>

				<section class="detail-section detail-overview detail-overview--aside">
					<div class="detail-overview-copy">
						<h2>{m.tv_overview()}</h2>
						<p>{selectedEpisode?.description || selected.description || m.tv_noDescription()}</p>
					</div>
				</section>

				<div class="detail-actions">
					<div class="detail-play-observer" bind:this={playObserverEl}>
						{#if !$showPlayer}
							<button
								disabled={contentUnavailable ||
									familySafeBlocked ||
									(isSeriesWithoutEpisode && !seriesExternalSourceUrl)}
								on:click={handlePlayClick}
								class="detail-play"
							>
								<svg class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20"
									><path d="M8 5v10l8-5-8-5z" /></svg
								>
								{#if familySafeBlocked}
									Family safe only
								{:else if contentUnavailable}
									Unavailable
								{:else if selected?.type === 'series'}
									{#if selectedEpisode}
										{#if isEpisodePlayable(selectedEpisode)}
											{m.tv_playSelectedEpisode()}
										{:else if selectedEpisode.externalUrl || seriesExternalSourceUrl}
											{m.tv_watchOn()}
											{selected?.provider || ((selected as any)?.trakt ? 'Trakt' : 'External')}
										{:else}
											{m.tv_noPlayer()}
										{/if}
									{:else if seriesExternalSourceUrl}
										{m.tv_watchOn()}
										{selected?.provider || ((selected as any)?.trakt ? 'Trakt' : 'External')}
									{:else}
										{m.tv_playSeries()}
									{/if}
								{:else if isInlinePlayable(selected)}
									{m.tv_playNow()}
								{:else}
									{m.tv_watchOn()} {selected?.provider || 'External'}
								{/if}
							</button>
						{/if}
					</div>

					{#if familySafeBlocked}
						<p class="detail-family-safe-note">
							Playback is blocked for this title while Family safe only is enabled.
						</p>
					{/if}

					{#if contentUnavailable}
						<p class="detail-family-safe-note">This title has been marked unavailable.</p>
					{/if}

					{#if isAuthenticated && selected.type === 'movie'}
						<button
							type="button"
							on:click={toggleWatchedStatus}
							class={`detail-toggle ${watchProgress?.isWatched ? 'detail-toggle--active' : ''}`}
						>
							{#if watchProgress?.isWatched}
								<CheckIcon class="h-4 w-4" />
								<span>{m.tv_markUnwatched()}</span>
							{:else}
								<EyeIcon class="h-4 w-4" />
								<span>{m.tv_markWatched()}</span>
							{/if}
						</button>
					{/if}

					{#if $authUser}
						{#key `${$authUser.id}:${selected.type}:${selected.id}:${saveEpisode?.season ?? ''}:${saveEpisode?.number ?? ''}`}
							<details bind:open={saveTitleOpen}>
								<summary class="detail-toggle">
									<BookmarkPlusIcon class="h-4 w-4" aria-hidden="true" />
									<span>Save</span>
								</summary>
								{#if saveTitleOpen}
									<SaveTitlePicker
										userId={$authUser.id}
										mediaId={Number(selected.id)}
										mediaType={selected.type}
										episode={saveEpisode}
									/>
								{/if}
							</details>
						{/key}
					{:else}
						<button type="button" class="detail-toggle" on:click={handleAuthRequired}>
							<BookmarkPlusIcon class="h-4 w-4" aria-hidden="true" />
							<span>Save</span>
						</button>
					{/if}

					{#if watchProgress && watchProgress.percent > 0 && watchProgress.percent < 85}
						<div class="detail-progress">
							<div class="detail-progress-label">
								<span>Progress</span>
								<span>{Math.round(watchProgress.percent)}%</span>
							</div>
							<div class="detail-progress-track">
								<div class="detail-progress-fill" style:width="{watchProgress.percent}%"></div>
							</div>
						</div>
					{/if}
				</div>
			</aside>

			<div class="detail-main">
				<div class="detail-main-content">
					<section class="detail-section detail-overview">
						<div class="detail-overview-copy">
							<h2>{m.tv_overview()}</h2>
							<p>{selectedEpisode?.description || selected.description || m.tv_noDescription()}</p>
						</div>
					</section>

					{#if selected.facets}
						<section class="detail-section">
							<h2>{m.tv_facets()}</h2>
							<FacetChips facets={selected.facets} />
						</section>
					{/if}

					{#if (selected as any).creators?.length}
						<section class="detail-section">
							<h2>{m.tv_creators()}</h2>
							<div class="detail-tags">
								{#each showAllCreators ? (selected as any).creators : (selected as any).creators.slice(0, MAX_NAMES) as c}
									<a href={`/people/${slugify(String(c))}`}>{c}</a>
								{/each}
								{#if (selected as any).creators.length > MAX_NAMES}
									<button
										class="detail-tags-more"
										on:click={() => (showAllCreators = !showAllCreators)}
										title={showAllCreators ? m.tv_showFewer() : m.tv_showAll()}
									>
										{#if showAllCreators}−{/if}{#if !showAllCreators}+{/if}
										{(selected as any).creators.length - MAX_NAMES}
									</button>
								{/if}
							</div>
						</section>
					{/if}

					{#if (selected as any).starring?.length}
						<section class="detail-section">
							<h2>{m.tv_athletes()}</h2>
							<div class="detail-tags">
								{#each showAllStarring ? (selected as any).starring : (selected as any).starring.slice(0, MAX_NAMES) as s}
									<a href={`/people/${slugify(String(s))}`}>{s}</a>
								{/each}
								{#if (selected as any).starring.length > MAX_NAMES}
									<button
										class="detail-tags-more"
										on:click={() => (showAllStarring = !showAllStarring)}
										title={showAllStarring ? m.tv_showFewer() : m.tv_showAll()}
									>
										{#if showAllStarring}−{/if}{#if !showAllStarring}+{/if}
										{(selected as any).starring.length - MAX_NAMES}
									</button>
								{/if}
							</div>
						</section>
					{/if}

					{#if selected.type === 'movie' && Array.isArray(selected.tracks) && selected.tracks.length}
						<section class="detail-section">
							<h2>{m.tv_tracklist()}</h2>
							<Tracklist tracks={selected.tracks} />
						</section>
					{/if}

					{#if selected.type === 'movie' && (spotChaptersLoading || spotChapters.length || spotChaptersError)}
						<section class="detail-section">
							<h2>{m.tv_spots()}</h2>
							{#if spotChaptersLoading}
								<p class="detail-muted">Loading…</p>
							{:else if spotChaptersError}
								<p class="detail-muted">{spotChaptersError}</p>
							{:else if !spotChapters.length}
								<p class="detail-muted">{m.tv_noSpotsYet()}</p>
							{:else}
								<SpotChaptersMapPanel chapters={spotChapters} />
							{/if}
						</section>
					{/if}

					{#if selected.type === 'series'}
						<section class="detail-section">
							<div class="detail-episodes-header">
								<h2>{m.tv_episodes()}</h2>
								{#if (selected as any).seasons?.length > 0}
									<select
										id="detail-season-select"
										class="detail-select"
										bind:value={selectedSeason}
										disabled={(selected as any).seasons?.length <= 1}
										on:change={(e) => {
											const next = Number((e.currentTarget as HTMLSelectElement).value);
											selectedSeason = next;
											const seasonForUrl = Number.isFinite(next) ? Math.max(1, next) : 1;
											Promise.resolve().then(() =>
												onSelectEpisode('pos:1', 'Episode 1', 1, seasonForUrl)
											);
											Promise.resolve().then(() => {
												try {
													episodesListEl?.scrollTo({ top: 0, behavior: 'smooth' });
												} catch {}
											});
										}}
									>
										{#each (selected as any).seasons as s}
											<option value={s.seasonNumber} class="bg-black text-gray-100">
												{s.customName || `${m.tv_season()} ${s.seasonNumber}`}
											</option>
										{/each}
									</select>
								{/if}
							</div>

							{#if loadingEpisodes}
								<p class="detail-muted">{m.tv_loadingEpisodes()}</p>
							{:else if episodes.length === 0}
								<p class="detail-muted">{m.tv_noEpisodes()}</p>
							{:else}
								<ul class="detail-episodes" bind:this={episodesListEl}>
									{#each episodes as ep}
										{@const epProgress = getEpisodeWatchProgress(ep.id, watchProgressMap)}
										<li>
											<a
												href={getEpisodeUrl(selected, {
													episodeNumber: ep.position ?? 1,
													seasonNumber: selectedSeasonNum
												})}
												class={`detail-episode ${selectedEpisode && selectedEpisode.id === ep.id ? 'detail-episode--active' : ''}`}
												on:click={(event) => {
													if (
														event.button !== 0 ||
														event.metaKey ||
														event.ctrlKey ||
														event.shiftKey ||
														event.altKey
													)
														return;
													event.preventDefault();
													onSelectEpisode(ep.id, decode(ep.title), ep.position, selectedSeasonNum);
												}}
											>
												<div class="detail-episode-thumb">
													{#if ep.thumbnail}
														<img
															src={ep.thumbnail}
															alt={decode(ep.title)}
															class={epProgress?.isWatched ? 'is-watched' : ''}
															loading="lazy"
															decoding="async"
														/>
													{:else}
														<div class="detail-episode-fallback"></div>
													{/if}
													{#if epProgress?.isWatched}
														<div class="detail-episode-status"><CheckIcon class="h-4 w-4" /></div>
													{/if}
													{#if epProgress && epProgress.percent > 0}
														<div class="detail-episode-progress">
															<div style:width="{epProgress.percent}%"></div>
														</div>
													{/if}
												</div>
												<div class="detail-episode-info">
													<span>{m.tv_ep()} {ep.position}</span>
													<strong>{decode(ep.title)}</strong>
												</div>
											</a>
											{#if isAuthenticated}
												<button
													type="button"
													on:click={(e) => toggleEpisodeWatchedStatus(ep.id, e)}
													class="detail-episode-toggle"
													title={epProgress?.isWatched ? 'Mark as unwatched' : 'Mark as watched'}
													aria-label={epProgress?.isWatched
														? 'Mark as unwatched'
														: 'Mark as watched'}
												>
													{#if epProgress?.isWatched}
														<EyeOffIcon class="h-4 w-4" />
													{:else}
														<EyeIcon class="h-4 w-4" />
													{/if}
												</button>
											{/if}
										</li>
									{/each}
								</ul>
							{/if}

							<div class="mt-6">
								<h3 class="text-sm font-medium text-white/80">{m.tv_spots()}</h3>
								{#if !selectedEpisode}
									<p class="detail-muted">{m.tv_selectEpisodeToSeeSpots()}</p>
								{:else}
									{@const selectedEpisodeId = selectedEpisode?.id ? String(selectedEpisode.id) : ''}
									{@const isEpisodeResolved =
										Boolean(selectedEpisodeId) && !selectedEpisodeId.startsWith('pos:')}
									{#if !isEpisodeResolved}
										<p class="detail-muted">Loading episode…</p>
									{:else if spotChaptersLoading}
										<p class="detail-muted">Loading…</p>
									{:else if spotChaptersError}
										<p class="detail-muted">{spotChaptersError}</p>
									{:else if !spotChapters.length}
										<p class="detail-muted">{m.tv_noSpotsYet()}</p>
									{:else}
										<SpotChaptersMapPanel chapters={spotChapters} />
									{/if}
								{/if}
							</div>
						</section>
					{/if}
				</div>
			</div>

			<aside class="detail-review-sidebar">
				<h2>{m.tv_ratingsAndReviews()}</h2>
				<BangerMeter
					mediaId={selected.id}
					initialRating={currentUserRating}
					onRatingChange={handleRatingChange}
					onRatingDelete={handleRatingDelete}
					onAuthRequired={handleAuthRequired}
					isWatched={watchProgress?.isWatched || false}
					averageRating={ratingsSummary?.averageRating || 0}
					ratingCount={ratingsSummary?.ratingCount || 0}
				/>

				{#if isAuthenticated && currentUserRating}
					{#if !reviewComposerOpen}
						<button type="button" class="detail-review-cta" on:click={openReviewComposer}>
							{m.tv_writeReview()}
						</button>
					{:else}
						<div class="detail-review-composer">
							<div class="detail-review-composer-title">
								{myReviewId ? m.tv_updateReview() : m.tv_writeShortReview()}
							</div>
							<textarea
								bind:this={reviewTextareaEl}
								bind:value={myReviewText}
								rows="4"
								placeholder={m.tv_reviewPlaceholder()}
								class="detail-review-textarea"
								disabled={myReviewSaving}
							></textarea>
							{#if myReviewError}
								<div class="detail-review-error">{myReviewError}</div>
							{/if}
							<div class="detail-review-composer-actions">
								<button
									type="button"
									class="detail-review-btn"
									disabled={myReviewSaving}
									on:click={() => (reviewComposerOpen = false)}
								>
									{m.tv_reviewCancel()}
								</button>
								<button
									type="button"
									class="detail-review-btn detail-review-btn--primary"
									disabled={myReviewSaving || !myReviewText.trim()}
									on:click={submitMyReview}
								>
									{myReviewId ? m.tv_reviewUpdate() : m.tv_reviewPost()}
								</button>
							</div>
						</div>
					{/if}
				{/if}

				<div class="detail-reviews">
					<div class="detail-reviews-title">{m.tv_reviews()}</div>
					{#if reviewsLoading}
						<p class="detail-review-note">{m.tv_loadingReviews()}</p>
					{:else if reviewsError}
						<p class="detail-review-note">{reviewsError}</p>
					{:else if reviews.length === 0}
						<p class="detail-review-note">{m.tv_noReviews()}</p>
					{:else}
						<div class="detail-reviews-list">
							{#each reviews as r (r.id)}
								{@const authorName = (r.author_name ?? '').trim()}
								{@const authorLabel = getPublicUserNameOrFallback(
									{ name: authorName || null },
									'Anonymous'
								)}
								{@const isMyReview = Boolean($authUser?.id && r.user_id === $authUser.id)}
								<article class="detail-review-item">
									<div class="detail-review-meta">
										<div class="detail-review-meta-main">
											{#if authorName}
											<a href={`/profile/${r.user_id}`} class="detail-review-author-link"
													>{authorLabel}</a
												>
											{:else}
												<span>{authorLabel}</span>
											{/if}
											<span aria-hidden="true">·</span>
											<span>{fmtReviewDate(r.created_at)}</span>
										</div>
										{#if isMyReview}
											<button
												type="button"
												class="detail-review-trash"
												aria-label="Delete review"
												title="Delete review"
												disabled={myReviewSaving}
												on:click={() => handleReviewDelete(r.id)}
											>
												<Trash2Icon class="size-3.5" />
											</button>
										{/if}
									</div>
									<div class="detail-review-body">{r.body}</div>
								</article>
							{/each}
						</div>
					{/if}
				</div>
			</aside>
		</div>
	</section>
{:else}
	<div class="detail-empty">
		<svg class="mx-auto mb-4 h-16 w-16 opacity-30" fill="currentColor" viewBox="0 0 20 20"
			><path d="M8 5v10l8-5-8-5z" /></svg
		>
		<p>{m.tv_selectPlaceholder()}</p>
	</div>
{/if}

<AuthDialog bind:open={showAuthDialog} />

<style>
	.detail-wrap {
		display: grid;
		gap: 2rem;
		overflow-x: visible;
	}

	.detail-header {
		display: grid;
		gap: 1rem;
		position: relative;
	}

	.detail-header-top {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1.5rem;
	}

	.detail-title {
		font-size: clamp(2rem, 4vw, 3.6rem);
		color: var(--jf-ink);
		text-shadow: 0 18px 40px rgba(2, 6, 23, 0.6);
	}

	.detail-exclusive-ribbon {
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		margin-top: 0.7rem;
		padding: 0.45rem 0.75rem;
		border-radius: 999px;
		border: 1px solid rgba(252, 211, 77, 0.32);
		background: linear-gradient(120deg, rgba(124, 22, 22, 0.45), rgba(8, 12, 24, 0.72));
		color: rgba(248, 250, 252, 0.9);
		font-size: 0.62rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		backdrop-filter: blur(10px);
	}

	.detail-exclusive-ribbon__label {
		font-weight: 700;
		color: rgba(255, 246, 214, 0.98);
	}

	.detail-exclusive-ribbon__icon {
		width: 1rem;
		height: 1rem;
		flex: 0 0 auto;
		object-fit: contain;
	}

	.detail-back {
		position: absolute;
		top: 0;
		left: 0.75rem;
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		height: 2.25rem;
		padding: 0 0.85rem;
		border-radius: 0.75rem;
		border: 1px solid rgba(248, 250, 252, 0.2);
		background: rgba(8, 12, 24, 0.75);
		color: rgba(248, 250, 252, 0.85);
		font-size: 0.6rem;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		box-shadow: 0 10px 30px -20px rgba(2, 6, 23, 0.8);
		transition:
			transform 0.2s ease,
			box-shadow 0.2s ease,
			background 0.2s ease;
	}

	.detail-back:hover {
		transform: translateY(-2px);
		background: rgba(15, 23, 42, 0.85);
		box-shadow: 0 16px 34px -22px rgba(2, 6, 23, 0.9);
	}

	.detail-back:focus-visible {
		outline: 2px solid rgba(229, 9, 20, 0.6);
		outline-offset: 3px;
	}

	:global(.detail-suggest) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 38px;
		height: 38px;
		border-radius: 999px;
		border: 1px solid rgba(248, 250, 252, 0.2);
		color: rgba(248, 250, 252, 0.75);
		background: rgba(8, 12, 24, 0.6);
		cursor: pointer;
		transition:
			transform 0.2s ease,
			color 0.2s ease;
	}

	:global(.detail-suggest:hover) {
		transform: translateY(-1px);
		color: rgba(248, 250, 252, 0.95);
	}

	.detail-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem 1.2rem;
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.16em;
		color: rgba(226, 232, 240, 0.65);
		align-items: center;
	}

	.detail-meta-actions {
		display: inline-flex;
		gap: 0.6rem;
		align-items: center;
	}

	.detail-warning-list {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		align-items: center;
	}

	.detail-warning-badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		color: rgba(248, 250, 252, 0.82);
	}

	.detail-warning-badge :global(svg) {
		width: 22px;
		height: 22px;
	}

	.detail-warning-tooltip-text {
		font-size: 0.875rem;
		line-height: 1.25rem;
		max-width: 16rem;
	}

	.detail-pill {
		padding: 0.3rem 0.6rem;
		border-radius: 999px;
		border: 1px solid rgba(248, 250, 252, 0.2);
		color: rgba(248, 250, 252, 0.85);
		font-size: 0.6rem;
		letter-spacing: 0.18em;
	}

	.detail-pill--paid {
		border-color: rgba(250, 204, 21, 0.6);
		color: rgba(254, 240, 138, 0.85);
	}

	.detail-pill--unavailable {
		border-color: rgba(251, 191, 36, 0.55);
		color: rgba(253, 230, 138, 0.92);
	}

	.detail-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		border-radius: 999px;
		border: 1px solid rgba(248, 250, 252, 0.2);
		color: rgba(248, 250, 252, 0.75);
		cursor: pointer;
		transition:
			transform 0.2s ease,
			color 0.2s ease;
		background: rgba(8, 12, 24, 0.6);
	}

	.detail-icon:hover {
		transform: translateY(-1px);
		color: rgba(248, 250, 252, 0.95);
	}

	.detail-icon--label {
		width: auto;
		padding: 0 0.7rem;
		font-size: 0.68rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.detail-icon-img {
		width: 18px;
		height: 18px;
	}

	.detail-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		overflow-x: visible;
		gap: 2rem;
	}

	.detail-aside {
		display: grid;
		gap: 0.4rem;
		align-content: start;
		min-width: 0;
	}

	.detail-poster {
		position: relative;
		border-radius: 24px;
		overflow: hidden;
		border: 1px solid rgba(248, 250, 252, 0.2);
		background: rgba(8, 12, 24, 0.6);
		box-shadow: 0 20px 45px -30px rgba(2, 6, 23, 0.8);
		aspect-ratio: 2 / 3;
		width: clamp(220px, 30vw, 300px);
		max-width: 100%;
	}

	.detail-poster-tools {
		position: absolute;
		top: 0.7rem;
		right: 0.7rem;
		z-index: 2;
		opacity: 0;
		transform: translateY(-0.2rem);
		pointer-events: none;
		transition:
			opacity 180ms cubic-bezier(0.16, 1, 0.3, 1),
			transform 180ms cubic-bezier(0.16, 1, 0.3, 1);
	}

	.detail-poster:hover .detail-poster-tools,
	.detail-poster:focus-within .detail-poster-tools {
		opacity: 1;
		transform: translateY(0);
		pointer-events: auto;
	}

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

	.detail-poster img {
		width: 100%;
		height: 100%;
		display: block;
		object-fit: cover;
	}

	.detail-poster--series img {
		object-fit: contain;
	}

	.detail-poster-fallback {
		height: 100%;
		background: linear-gradient(160deg, rgba(229, 9, 20, 0.4), rgba(37, 99, 235, 0.3));
	}

	@keyframes detail-poster-spin {
		from {
			transform: rotate(0deg);
		}

		to {
			transform: rotate(360deg);
		}
	}

	.detail-actions {
		display: grid;
		gap: 0.6rem;
		margin-top: 0;
	}

	.detail-play {
		width: 100%;
		border-radius: 14px;
		border: 1px solid rgba(229, 9, 20, 0.5);
		background: linear-gradient(120deg, rgba(229, 9, 20, 0.95), rgba(229, 9, 20, 0.7));
		color: #fff;
		padding: 0.6rem 0.9rem;
		font-size: 0.68rem;
		font-weight: 600;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		display: inline-flex;
		justify-content: center;
		align-items: center;
		gap: 0.6rem;
		cursor: pointer;
		box-shadow: 0 20px 45px -30px rgba(229, 9, 20, 0.8);
	}

	.detail-play:disabled {
		border-color: rgba(148, 163, 184, 0.3);
		background: rgba(30, 41, 59, 0.35);
		color: rgba(226, 232, 240, 0.65);
		cursor: not-allowed;
		box-shadow: none;
	}

	.detail-family-safe-note {
		margin: 0.75rem 0 0;
		color: rgba(226, 232, 240, 0.76);
		font-size: 0.88rem;
		line-height: 1.5;
	}

	.detail-toggle {
		width: 100%;
		border-radius: 16px;
		border: 1px solid rgba(248, 250, 252, 0.18);
		background: rgba(8, 12, 24, 0.65);
		color: rgba(226, 232, 240, 0.85);
		padding: 0.7rem 1rem;
		font-size: 0.75rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		cursor: pointer;
	}

	.detail-toggle--active {
		border-color: rgba(34, 197, 94, 0.5);
		color: rgba(187, 247, 208, 0.9);
	}

	summary.detail-toggle::-webkit-details-marker {
		display: none;
	}

	.detail-progress {
		border-radius: 16px;
		border: 1px solid rgba(248, 250, 252, 0.12);
		background: rgba(7, 10, 20, 0.7);
		padding: 0.75rem;
	}

	.detail-progress-label {
		display: flex;
		justify-content: space-between;
		font-size: 0.6rem;
		text-transform: uppercase;
		letter-spacing: 0.2em;
		color: rgba(226, 232, 240, 0.7);
	}

	.detail-progress-track {
		margin-top: 0.5rem;
		height: 0.25rem;
		border-radius: 999px;
		background: rgba(248, 250, 252, 0.15);
		overflow: hidden;
	}

	.detail-progress-fill {
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, rgba(229, 9, 20, 0.9), rgba(229, 9, 20, 0.6));
	}

	.detail-main {
		display: grid;
		gap: 1.6rem;
		align-items: start;
		overflow-x: hidden;
		min-width: 0;
	}

	.detail-main-content {
		display: grid;
		gap: 1.6rem;
		grid-column: 1;
		min-width: 0;
	}

	.detail-main-content > * {
		min-width: 0;
	}

	.detail-section h2 {
		font-size: 0.85rem;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: rgba(226, 232, 240, 0.7);
	}

	.detail-section,
	.detail-overview-copy {
		min-width: 0;
	}

	.detail-section.detail-overview {
		margin-bottom: -0.4rem;
	}

	.detail-overview--aside {
		display: none;
	}

	.detail-review-sidebar {
		display: grid;
		gap: 0.6rem;
		align-content: start;
		min-height: 0;
		grid-column: auto;
		min-width: 0;
		overflow: visible;
		width: 100%;
		max-width: 100%;
	}

	.detail-review-note {
		margin-top: 0.2rem;
		font-size: 0.65rem;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: rgba(226, 232, 240, 0.55);
	}

	.detail-review-cta {
		margin-top: 0.35rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 2.3rem;
		padding: 0 1rem;
		border-radius: 999px;
		border: 1px solid rgba(248, 250, 252, 0.18);
		background: rgba(8, 12, 24, 0.6);
		color: rgba(226, 232, 240, 0.85);
		font-size: 0.7rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		cursor: pointer;
		transition:
			transform 0.2s ease,
			background 0.2s ease;
	}

	.detail-review-cta:hover {
		transform: translateY(-1px);
		background: rgba(15, 23, 42, 0.75);
	}

	.detail-review-composer {
		margin-top: 0.45rem;
		border-radius: 1rem;
		border: 1px solid rgba(248, 250, 252, 0.12);
		background: rgba(8, 12, 24, 0.7);
		padding: 0.9rem;
		display: grid;
		gap: 0.6rem;
	}

	.detail-review-composer-title {
		font-size: 0.7rem;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: rgba(226, 232, 240, 0.7);
	}

	.detail-review-textarea {
		width: 100%;
		resize: vertical;
		min-height: 88px;
		border-radius: 0.85rem;
		border: 1px solid rgba(248, 250, 252, 0.18);
		background: rgba(255, 255, 255, 0.04);
		padding: 0.75rem 0.85rem;
		color: rgba(226, 232, 240, 0.88);
		font-size: 0.85rem;
		line-height: 1.5;
		outline: none;
	}

	.detail-review-textarea:focus {
		border-color: rgba(229, 9, 20, 0.55);
		box-shadow: 0 0 0 3px rgba(229, 9, 20, 0.2);
	}

	.detail-review-composer-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}

	.detail-review-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 2.1rem;
		padding: 0 0.9rem;
		border-radius: 999px;
		border: 1px solid rgba(248, 250, 252, 0.18);
		background: rgba(255, 255, 255, 0.04);
		color: rgba(226, 232, 240, 0.8);
		font-size: 0.7rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		cursor: pointer;
		transition:
			background 0.2s ease,
			transform 0.2s ease;
	}

	.detail-review-btn:hover {
		background: rgba(255, 255, 255, 0.07);
		transform: translateY(-1px);
	}

	.detail-review-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
		transform: none;
	}

	.detail-review-btn--primary {
		border-color: rgba(229, 9, 20, 0.55);
		background: rgba(229, 9, 20, 0.18);
		color: rgba(255, 255, 255, 0.92);
	}

	.detail-review-btn--primary:hover {
		background: rgba(229, 9, 20, 0.24);
	}

	.detail-review-trash {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 999px;
		border: 1px solid rgba(248, 250, 252, 0.1);
		background: rgba(255, 255, 255, 0.03);
		color: rgba(248, 113, 113, 0.76);
		cursor: pointer;
		flex-shrink: 0;
		transition:
			background 0.2s ease,
			transform 0.2s ease,
			color 0.2s ease;
	}

	.detail-review-trash:hover {
		background: rgba(127, 29, 29, 0.24);
		color: rgba(254, 202, 202, 0.96);
		transform: translateY(-1px);
	}

	.detail-review-trash:disabled {
		opacity: 0.5;
		cursor: not-allowed;
		transform: none;
	}

	.detail-review-error {
		font-size: 0.75rem;
		color: rgba(254, 202, 202, 0.92);
	}

	.detail-reviews {
		margin-top: 0.35rem;
		display: grid;
		gap: 0.5rem;
	}

	.detail-reviews-title {
		font-size: 0.7rem;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: rgba(226, 232, 240, 0.7);
	}

	.detail-reviews-list {
		display: grid;
		gap: 0.6rem;
	}

	.detail-review-item {
		border-radius: 1rem;
		border: 1px solid rgba(248, 250, 252, 0.12);
		background: rgba(8, 12, 24, 0.65);
		padding: 0.85rem;
	}

	.detail-review-meta {
		display: flex;
		justify-content: space-between;
		gap: 0.75rem;
		align-items: center;
		font-size: 0.65rem;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: rgba(226, 232, 240, 0.55);
	}

	.detail-review-meta-main {
		display: inline-flex;
		gap: 0.45rem;
		align-items: baseline;
		min-width: 0;
		flex-wrap: wrap;
	}

	.detail-review-author-link {
		color: inherit;
		text-decoration: underline;
		text-decoration-color: currentColor;
		text-underline-offset: 0.25em;
	}

	.detail-review-author-link:hover {
		text-decoration-thickness: 2px;
	}

	.detail-review-body {
		margin-top: 0.55rem;
		white-space: pre-wrap;
		color: rgba(226, 232, 240, 0.82);
		line-height: 1.55;
		font-size: 0.9rem;
	}

	.detail-review-sidebar h2 {
		font-size: 0.85rem;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: rgba(226, 232, 240, 0.7);
	}

	.detail-section p {
		margin-top: 0.75rem;
		color: rgba(226, 232, 240, 0.78);
		line-height: 1.7;
		overflow-wrap: anywhere;
	}

	.detail-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}

	.detail-tags span,
	.detail-tags a,
	.detail-tags-more {
		padding: 0.3rem 0.6rem;
		border-radius: 999px;
		border: 1px solid rgba(248, 250, 252, 0.18);
		font-size: 0.65rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: rgba(226, 232, 240, 0.75);
		background: rgba(8, 12, 24, 0.6);
	}

	.detail-tags a {
		text-decoration: none;
		transition:
			color 150ms ease,
			border-color 150ms ease;
	}

	.detail-tags a:hover {
		color: rgba(248, 250, 252, 0.92);
		border-color: rgba(248, 250, 252, 0.28);
	}

	.detail-tags a:focus-visible {
		outline: 2px solid rgba(248, 250, 252, 0.22);
		outline-offset: 2px;
	}

	.detail-tags-more {
		cursor: pointer;
	}

	.detail-episodes-header {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
		justify-content: space-between;
	}

	.detail-select {
		border-radius: 999px;
		border: 1px solid rgba(248, 250, 252, 0.2);
		background: rgba(8, 12, 24, 0.6);
		padding: 0.5rem 1rem;
		color: rgba(248, 250, 252, 0.9);
		font-size: 0.7rem;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}

	.detail-episodes {
		margin: 1rem 0 0;
		display: grid;
		gap: 0.75rem;
		max-height: 420px;
		overflow: auto;
		padding-right: 0.5rem;
		padding-left: 0;
		list-style: none;
	}

	.detail-episodes li {
		position: relative;
	}

	.detail-episode {
		width: 100%;
		display: grid;
		grid-template-columns: 120px 1fr;
		gap: 1rem;
		align-items: center;
		padding: 0.75rem;
		padding-right: 3.25rem;
		border-radius: 18px;
		border: 1px solid rgba(248, 250, 252, 0.15);
		background: rgba(8, 12, 24, 0.6);
		color: rgba(248, 250, 252, 0.85);
		text-align: left;
	}

	.detail-episode--active {
		border-color: rgba(229, 9, 20, 0.5);
	}

	.detail-episode-thumb {
		position: relative;
		width: 120px;
		height: 70px;
		border-radius: 12px;
		overflow: hidden;
		background: rgba(6, 10, 20, 0.8);
	}

	.detail-episode-thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.detail-episode-thumb img.is-watched {
		opacity: 0.45;
	}

	.detail-episode-fallback {
		width: 100%;
		height: 100%;
		background: linear-gradient(140deg, rgba(59, 130, 246, 0.35), rgba(229, 9, 20, 0.3));
	}

	.detail-episode-status {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		color: rgba(187, 247, 208, 0.9);
		background: rgba(2, 6, 23, 0.6);
	}

	.detail-episode-progress {
		position: absolute;
		bottom: 0;
		left: 0;
		right: 0;
		height: 4px;
		background: rgba(248, 250, 252, 0.2);
	}

	.detail-episode-progress div {
		height: 100%;
		background: linear-gradient(90deg, rgba(229, 9, 20, 0.9), rgba(229, 9, 20, 0.6));
	}

	.detail-episode-info {
		display: grid;
		gap: 0.25rem;
	}

	.detail-episode-info span {
		font-size: 0.65rem;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: rgba(226, 232, 240, 0.55);
	}

	.detail-episode-info strong {
		font-size: 0.95rem;
		font-weight: 600;
	}

	.detail-episode-toggle {
		position: absolute;
		right: 0.85rem;
		top: 50%;
		transform: translateY(-50%);
		border-radius: 0;
		border: none;
		background: transparent;
		color: rgba(226, 232, 240, 0.65);
		width: 34px;
		height: 34px;
		transition:
			color 0.2s ease,
			transform 0.2s ease;
	}

	.detail-episode-toggle:hover {
		color: rgba(248, 250, 252, 0.95);
		transform: translateY(-50%) scale(1.06);
	}

	.detail-episode-toggle:focus-visible {
		outline: 2px solid rgba(229, 9, 20, 0.6);
		outline-offset: 3px;
	}

	.detail-muted {
		color: rgba(226, 232, 240, 0.6);
		font-size: 0.9rem;
		margin-top: 0.75rem;
	}

	.detail-empty {
		text-align: center;
		color: rgba(226, 232, 240, 0.6);
		padding: 3rem 1rem;
	}

	@media (min-width: 1200px) {
		.detail-grid {
			grid-template-columns: clamp(240px, 22vw, 300px) minmax(0, 1fr) clamp(240px, 22vw, 300px);
			gap: clamp(1.25rem, 2vw, 2rem);
		}

		.detail-review-sidebar {
			grid-column: 3;
			min-height: 420px;
		}
	}

	@media (min-width: 1200px) and (max-width: 1339px) {
		.detail-wrap--feature .detail-grid {
			grid-template-columns: minmax(272px, 320px) minmax(0, 1fr);
			grid-template-rows: auto auto;
			column-gap: clamp(1.5rem, 2.8vw, 2.25rem);
			row-gap: 1.75rem;
			align-items: start;
		}

		.detail-wrap--feature .detail-aside,
		.detail-wrap--feature .detail-main,
		.detail-wrap--feature .detail-review-sidebar {
			order: initial;
		}

		.detail-wrap--feature .detail-aside {
			grid-column: 1;
			grid-row: 1;
			justify-items: stretch;
			gap: 0.85rem;
		}

		.detail-wrap--feature .detail-poster,
		.detail-wrap--feature .detail-actions,
		.detail-wrap--feature .detail-review-sidebar {
			max-width: 320px;
		}

		.detail-wrap--feature .detail-poster,
		.detail-wrap--feature .detail-actions {
			width: 100%;
		}

		.detail-wrap--feature .detail-main {
			grid-column: 2;
			grid-row: 1 / span 2;
			align-self: start;
		}

		.detail-wrap--feature .detail-main-content {
			grid-column: auto;
		}

		.detail-wrap--feature .detail-review-sidebar {
			grid-column: 1;
			grid-row: 2;
			min-width: 0;
			min-height: 0;
			margin-top: 0;
			gap: 0.75rem;
		}
	}

	@media (max-width: 960px) {
		.detail-main-content {
			grid-column: 1 / -1;
		}

		.detail-review-sidebar {
			min-height: 0;
		}

		.detail-aside {
			order: 1;
		}

		.detail-main {
			order: 3;
		}

		.detail-review-sidebar {
			order: 2;
		}
	}

	@media (min-width: 641px) and (max-width: 1199px) {
		.detail-wrap--feature .detail-grid {
			grid-template-columns: minmax(256px, 312px) minmax(0, 1fr);
			grid-template-rows: auto auto;
			column-gap: clamp(1.25rem, 3vw, 2.25rem);
			row-gap: 1.75rem;
			align-items: start;
		}

		.detail-wrap--feature .detail-aside,
		.detail-wrap--feature .detail-main,
		.detail-wrap--feature .detail-review-sidebar {
			order: initial;
		}

		.detail-wrap--feature .detail-aside {
			grid-column: 1;
			grid-row: 1;
			justify-items: stretch;
			gap: 0.85rem;
		}

		.detail-wrap--feature .detail-poster {
			width: 100%;
			max-width: 312px;
		}

		.detail-wrap--feature .detail-actions {
			width: 100%;
			max-width: 312px;
		}

		.detail-wrap--feature .detail-main {
			grid-column: 2;
			grid-row: 1 / span 2;
			align-self: start;
		}

		.detail-wrap--feature .detail-main-content {
			grid-column: auto;
		}

		.detail-wrap--feature .detail-review-sidebar {
			grid-column: 1;
			grid-row: 2;
			min-width: 0;
			max-width: 312px;
			margin-top: 0;
			gap: 0.75rem;
		}
	}

	@media (max-width: 640px) {
		.detail-header {
			position: relative;
			padding-top: 2.25rem;
		}

		.detail-header-top {
			flex-direction: column;
			align-items: flex-start;
			padding-right: 0;
		}

		.detail-back {
			margin-top: 0;
			margin-bottom: 0.5rem;
		}

		.detail-title {
			font-size: clamp(1.6rem, 8vw, 2.4rem);
		}

		.detail-exclusive-ribbon {
			font-size: 0.56rem;
			letter-spacing: 0.09em;
			gap: 0.4rem;
			padding: 0.4rem 0.6rem;
		}

		:global(.detail-suggest) {
			position: fixed;
			top: 0.75rem;
			right: 0.75rem;
			z-index: 30;
			margin: 0;
			transform: none;
		}

		.detail-meta {
			font-size: 0.65rem;
			letter-spacing: 0.12em;
		}

		.detail-aside {
			justify-items: center;
			gap: 0.8rem;
		}

		.detail-poster {
			width: min(72vw, 240px);
			justify-self: center;
		}

		.detail-actions {
			width: 100%;
			max-width: 360px;
			margin: 0 auto;
		}

		.detail-play-fixedbar {
			position: fixed;
			left: 0;
			right: 0;
			top: 0.75rem;
			top: calc(env(safe-area-inset-top) + 0.75rem);
			z-index: 35;
			pointer-events: none;
		}

		.detail-play-fixedinner {
			width: 100%;
			max-width: 360px;
			margin: 0 auto;
			padding: 0 1.25rem;
			pointer-events: auto;
		}

		.detail-episodes {
			max-height: 340px;
		}
	}

	@media (orientation: landscape) and (max-height: 500px) {
		.detail-wrap {
			display: grid;
			gap: 1rem;
			grid-template-rows: auto 1fr;
		}

		.detail-header {
			position: relative;
			padding-top: 1rem;
			padding-bottom: 0.5rem;
			grid-row: 1;
		}

		.detail-header-top {
			flex-direction: row;
			align-items: center;
			gap: 0.75rem;
			justify-content: space-between;
		}

		.detail-back {
			margin: 0;
			flex-shrink: 0;
		}

		.detail-title {
			margin-bottom: 0.25rem;
		}

		.detail-meta {
			letter-spacing: 0.12em;
			gap: 0.5rem;
			flex-wrap: wrap;
		}

		:global(.detail-suggest) {
			position: static;
			flex-shrink: 0;
			z-index: auto;
			margin: 0;
			transform: none;
			width: 32px;
			height: 32px;
		}

		.detail-grid {
			grid-template-columns: auto 1fr;
			gap: 1rem;
			align-items: start;
			grid-row: 2;
			overflow-y: auto;
			-webkit-overflow-scrolling: touch;
		}

		.detail-aside {
			display: grid;
			grid-template-columns: 1fr;
			grid-template-rows: auto auto auto;
			gap: 0.6rem;
			align-items: start;
			justify-items: stretch;
			min-width: 0;
			grid-column: 1;
			grid-row: 1 / span 2;
		}

		.detail-poster {
			width: clamp(140px, 35vh, 180px);
			justify-self: center;
			grid-column: 1;
			grid-row: 1;
			aspect-ratio: 2 / 3;
		}

		.detail-overview--aside {
			display: block;
			grid-column: 1;
			grid-row: 2;
			min-width: 0;
		}

		.detail-overview--aside h2 {
			margin-bottom: 0.3rem;
		}

		.detail-overview--aside p {
			line-height: 1.3;
			margin-top: 0.3rem;
		}

		.detail-main .detail-section.detail-overview {
			display: none;
		}

		.detail-actions {
			width: 100%;
			max-width: none;
			margin: 0;
			align-self: start;
			grid-column: 1;
			grid-row: 3;
			display: flex;
			gap: 0.4rem;
			flex-direction: column;
		}

		.detail-play {
			width: 100%;
			padding: 0.5rem 0.6rem;
		}

		.detail-main {
			grid-column: 2;
			grid-row: 1 / span 2;
			min-width: 0;
			gap: 1rem;
		}

		.detail-review-sidebar {
			grid-column: 1 / -1;
			grid-row: 3;
			min-width: 0;
			max-width: 100%;
			min-height: 0;
			margin-top: 0;
			gap: 0.5rem;
		}

		.detail-section p {
			line-height: 1.4;
			margin-top: 0.5rem;
		}

		.detail-episodes {
			max-height: 280px;
		}
	}

	@media (max-width: 844px) and (orientation: landscape) and (max-height: 550px) {
		.detail-wrap {
			display: grid;
			gap: 0.75rem;
			grid-template-rows: auto 1fr;
		}

		.detail-header {
			padding-top: 0.75rem;
			padding-bottom: 0.4rem;
		}

		.detail-meta {
			gap: 0.35rem;
		}

		:global(.detail-suggest) {
			width: 28px;
			height: 28px;
		}

		.detail-grid {
			grid-template-columns: clamp(120px, 30vh, 160px) minmax(0, 1fr);
			gap: 0.75rem;
		}

		.detail-aside {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto auto;
			gap: 0.5rem;
			grid-column: 1;
			grid-row: 1;
			align-content: start;
		}

		.detail-poster {
			width: 100%;
			grid-column: 1;
			grid-row: 1;
			justify-self: stretch;
		}

		.detail-overview--aside {
			display: none;
		}

		.detail-actions {
			grid-column: 1;
			grid-row: 2;
			gap: 0.35rem;
		}

		.detail-play {
			padding: 0.35rem 0.5rem;
		}

		.detail-main {
			grid-column: 2;
			grid-row: 1;
			gap: 0.8rem;
		}

		.detail-main .detail-section.detail-overview {
			display: block;
		}

		.detail-review-sidebar {
			grid-column: 1;
			grid-row: 2;
		}

		.detail-review-sidebar {
			grid-column: 1 / -1;
		}

		.detail-section p {
			margin-top: 0.4rem;
		}
	}

	@media (min-width: 641px) {
		.detail-header {
			padding-top: 3.5rem;
		}
	}

	.provider-icon {
		display: inline-block;
		background-color: currentColor;
		-webkit-mask-repeat: no-repeat;
		-webkit-mask-position: center;
		-webkit-mask-size: contain;
		mask-repeat: no-repeat;
		mask-position: center;
		mask-size: contain;
	}

	.provider-icon-youtube {
		-webkit-mask-image: url('/icons/brand-youtube.svg');
		mask-image: url('/icons/brand-youtube.svg');
	}

	.provider-icon-vimeo {
		-webkit-mask-image: url('/icons/brand-vimeo.svg');
		mask-image: url('/icons/brand-vimeo.svg');
	}
</style>
