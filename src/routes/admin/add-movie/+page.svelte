<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount, untrack } from 'svelte';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { cleanImportedDescription } from '$lib/tv/imported-description';
	import {
		getYouTubeThumbnailCandidates,
		isLikelyMissingYouTubeThumbnail,
		isYouTubeVideoId
	} from '$lib/youtube-thumbnails';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const submission = untrack(() => data.submission);
	const submissionQuery = submission ? `&submission=${submission.id}` : '';

	// Source URL state (YouTube or Vimeo)
	let sourceUrl = $state(submission?.sourceUrl ?? '');
	let fetchingMeta = $state(false);
	let metaError = $state('');
	let metaFetched = $state(false);

	// Form fields
	let title = $state(submission?.title ?? '');
	let slug = $state('');
	let slugTouched = $state(false);
	let description = $state('');
	let year = $state('');
	let duration = $state('');
	let videoId = $state('');
	let vimeoId = $state('');
	let streamUrl = $state('');
	let thumbnailUrl = $state('');
	let posterUrl = $state('');
	let posterFilename = $state('');
	let posterTouched = $state(false);
	let blurhash = $state('');
	let externalUrl = $state(submission?.sourceUrl ?? '');
	let trakt = $state('');
	let creators = $state('');
	let starring = $state('');
	let paid = $state(false);
	let provider = $state('');
	let generatingPoster = $state(false);
	let posterGenerationError = $state('');
	let generatedPosterPreviewUrl = $state('');
	let generatedPosterSourceLabel = $state('');
	let includeTitleInPosterPrompt = $state(false);
	let uploadingPoster = $state(false);
	const posterRequests = new AbortController();

	// Autofill (creators / athletes)
	let creatorsSuggestions = $state<string[]>([]);
	let creatorsSuggestOpen = $state(false);
	let creatorsSuggestLoading = $state(false);
	let creatorsSuggestError = $state('');
	let creatorsSuggestAbort: AbortController | null = null;

	let starringSuggestions = $state<string[]>([]);
	let starringSuggestOpen = $state(false);
	let starringSuggestLoading = $state(false);
	let starringSuggestError = $state('');
	let starringSuggestAbort: AbortController | null = null;

	// YouTube thumbnail preview (best-effort)
	let youtubeThumbUrl = $state('');
	let youtubeThumbCandidates: string[] = $state([]);
	let youtubeThumbIndex = $state(0);
	let youtubeThumbFailed = $state(false);
	let lastThumbVideoId = $state('');

	// Vimeo thumbnail preview
	let vimeoThumbUrl = $state('');
	let vimeoThumbFailed = $state(false);

	// Blurhash state
	let generatingBlurhash = $state(false);
	let blurhashError = $state('');

	// Playlist / series state
	type PlaylistItem = {
		id: string;
		title: string;
		description?: string;
		publishedAt?: string;
		thumbnail?: string;
		position: number;
	};
	type PlaylistMeta = {
		playlistId: string;
		title: string;
		channelName: string;
		description?: string;
		videoCount: number;
		year: string;
		items: PlaylistItem[];
	};
	let detectedPlaylistId = $state(
		submission?.sourceUrl && !extractVideoId(submission.sourceUrl)
			? (extractPlaylistId(submission.sourceUrl) ?? '')
			: ''
	);
	let playlistMeta = $state<PlaylistMeta | null>(null);
	let fetchingPlaylist = $state(false);
	let playlistError = $state('');
	let playlistFetched = $state(false);
	let normalizingPlaylist = $state(false);
	let playlistNormalizeError = $state('');
	let seriesTitle = $state(submission?.title ?? '');
	let seriesSlug = $state('');
	let seriesSlugTouched = $state(false);
	let seriesDescription = $state('');
	let seriesYear = $state('');
	let seriesCreators = $state('');
	let seriesStarring = $state('');
	let seriesPaid = $state(false);
	type EpisodeOrder = 'playlist' | 'reverse' | 'oldest' | 'newest';
	type SeasonDraft = {
		playlistId: string;
		customName: string;
		episodeOrder: EpisodeOrder;
		excludedVideoIds: string[];
	};
	let seasonDrafts = $state<SeasonDraft[]>([]);
	let orderedPlaylistItems = $derived(
		orderPlaylistItems(playlistMeta?.items ?? [], seasonDrafts[0]?.episodeOrder ?? 'playlist')
	);
	let previewItems = $derived(
		orderedPlaylistItems.filter(
			(item) => !(seasonDrafts[0]?.excludedVideoIds ?? []).includes(item.id)
		)
	);
	let previewEpisodeNumbers = $derived(
		new Map(previewItems.map((item, index) => [item.id, index + 1]))
	);
	let seriesPosterUrl = $state('');
	let seriesPosterFilename = $state('');
	let seriesBlurhash = $state('');
	let generatingSeriesBlurhash = $state(false);
	let seriesBlurhashError = $state('');
	let generatingSeriesPoster = $state(false);
	let seriesPosterGenerationError = $state('');
	let seriesGeneratedPosterPreviewUrl = $state('');
	let seriesGeneratedPosterSourceLabel = $state('');
	let seriesIncludeTitleInPoster = $state(false);
	let uploadingSeriesPoster = $state(false);

	onMount(() => {
		if (submission) {
			updateSlug();
			if (detectedPlaylistId) {
				void fetchPlaylistMetadata();
			} else {
				const source = parseSource(sourceUrl);
				if (source && source.provider !== 'direct') void fetchMetadata();
			}
		}
		return () => posterRequests.abort();
	});

	type PosterResult = { posterUrl: string; sourceWidth?: number; sourceHeight?: number };
	type PosterResponse = {
		id?: string;
		state?: 'queued' | 'running' | 'ready' | 'failed';
		result?: PosterResult;
		message?: string;
	};

	async function requestPoster(input: Record<string, unknown>) {
		const endpoint = '/api/admin/generate-poster';
		const signal = posterRequests.signal;
		const response = await fetch(endpoint, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(input),
			signal
		});
		let job = (await response.json().catch(() => ({}))) as PosterResponse;
		if (!response.ok) throw new Error(job.message || 'Could not start poster generation.');
		const id = job.id;
		const deadline = Date.now() + 250_000;
		while (id && (job.state === 'queued' || job.state === 'running') && Date.now() < deadline) {
			await new Promise((resolve) => setTimeout(resolve, 3000));
			const status = await fetch(`${endpoint}?job=${encodeURIComponent(id)}`, { signal });
			job = await status.json().catch(() => ({}));
			if (!status.ok) throw new Error(job.message || 'Could not check the poster.');
		}
		if (job.state !== 'ready' || !job.result?.posterUrl) {
			throw new Error(job.message || 'The poster is taking longer than expected. Reopen this submission to check it.');
		}
		return job.result;
	}

	function usePoster(result: PosterResult, series: boolean) {
		const name = result.posterUrl.split('/').at(-1)?.replace(/-[0-9a-f]{20}(?=\.webp$)/, '') ?? '';
		const source = result.sourceWidth && result.sourceHeight
			? `${result.sourceWidth}×${result.sourceHeight} thumbnail used`
			: '';
		if (series) {
			seriesPosterUrl = result.posterUrl;
			seriesPosterFilename = name;
			seriesGeneratedPosterPreviewUrl = result.posterUrl;
			seriesGeneratedPosterSourceLabel = source;
			seriesBlurhash = '';
		} else {
			posterUrl = result.posterUrl;
			posterFilename = name;
			generatedPosterPreviewUrl = result.posterUrl;
			generatedPosterSourceLabel = source;
			posterTouched = true;
			blurhash = '';
		}
	}

	async function uploadPosterFile(event: Event, series: boolean) {
		const field = event.currentTarget as HTMLInputElement;
		const file = field.files?.[0];
		field.value = '';
		if (!file) return;
		if (series) {
			uploadingSeriesPoster = true;
			seriesPosterGenerationError = '';
		} else {
			uploadingPoster = true;
			posterGenerationError = '';
		}
		try {
			if (file.size > 4 * 1024 * 1024) throw new Error('Choose a poster under 4 MB.');
			const body = new FormData();
			body.set('poster', file);
			body.set('slug', series ? seriesSlug : slug);
			const response = await fetch('/api/admin/upload-poster', { method: 'POST', body, signal: posterRequests.signal });
			const result = await response.json().catch(() => ({}));
			if (!response.ok || !result.posterUrl) throw new Error(result.message || 'Could not upload the poster.');
			usePoster(result, series);
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Could not upload the poster.';
			if (series) seriesPosterGenerationError = message;
			else posterGenerationError = message;
		} finally {
			if (series) uploadingSeriesPoster = false;
			else uploadingPoster = false;
		}
	}

	function extractPlaylistId(url: string): string | null {
		const trimmed = url.trim();
		if (!trimmed) return null;
		try {
			const u = new URL(trimmed);
			const host = u.hostname.toLowerCase();
			if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
				// https://www.youtube.com/playlist?list=PLxxx
				const listParam = u.searchParams.get('list');
				if (listParam && /^[A-Za-z0-9_-]{10,}$/.test(listParam)) return listParam;
			}
		} catch {
			// not a URL — check if it looks like a raw playlist ID
		}
		// Accept raw playlist IDs (PL prefix, 34 chars, or other valid formats)
		if (/^PL[A-Za-z0-9_-]{16,}$/.test(trimmed)) return trimmed;
		return null;
	}

	function updateSeriesSlug() {
		if (!seriesSlugTouched) {
			seriesSlug = seriesYear
				? `${slugify(seriesTitle)}-${seriesYear}`
				: slugify(seriesTitle);
		}
		if (!seriesGeneratedPosterPreviewUrl && (!seriesPosterFilename || seriesPosterFilename === `${seriesSlug}.webp`)) {
			seriesPosterFilename = seriesSlug ? `${seriesSlug}.webp` : '';
			seriesPosterUrl = seriesSlug ? `/images/posters/${seriesSlug}.webp` : '';
		}
	}

	function addSeasonDraft() {
		seasonDrafts = [
			...seasonDrafts,
			{ playlistId: '', customName: '', episodeOrder: 'playlist', excludedVideoIds: [] }
		];
	}

	function removeSeasonDraft(index: number) {
		if (seasonDrafts.length <= 1) return;
		seasonDrafts = seasonDrafts.filter((_, i) => i !== index);
	}

	function updateSeasonDraftPlaylist(index: number, value: string) {
		const parsed = extractPlaylistId(value);
		const nextValue = parsed ?? value.trim();
		seasonDrafts = seasonDrafts.map((season, i) =>
			i === index ? { ...season, playlistId: nextValue } : season
		);
	}

	function updateSeasonDraftName(index: number, value: string) {
		seasonDrafts = seasonDrafts.map((season, i) =>
			i === index ? { ...season, customName: value } : season
		);
	}

	function updateSeasonDraftOrder(index: number, episodeOrder: EpisodeOrder) {
		seasonDrafts = seasonDrafts.map((season, i) =>
			i === index ? { ...season, episodeOrder } : season
		);
	}

	function setEpisodeIncluded(videoId: string, included: boolean) {
		seasonDrafts = seasonDrafts.map((season, index) => {
			if (index !== 0) return season;
			const excludedVideoIds = included
				? season.excludedVideoIds.filter((id) => id !== videoId)
				: [...new Set([...season.excludedVideoIds, videoId])];
			return { ...season, excludedVideoIds };
		});
	}

	function orderPlaylistItems(items: PlaylistItem[], episodeOrder: EpisodeOrder): PlaylistItem[] {
		if (episodeOrder === 'playlist') return items;
		if (episodeOrder === 'reverse') return items.toReversed();

		const direction = episodeOrder === 'oldest' ? 1 : -1;
		return items
			.map((item, index) => ({ item, index, publishedAt: Date.parse(item.publishedAt ?? '') }))
			.sort((a, b) => {
				const aHasDate = Number.isFinite(a.publishedAt);
				const bHasDate = Number.isFinite(b.publishedAt);
				if (!aHasDate && !bHasDate) return a.index - b.index;
				if (!aHasDate) return 1;
				if (!bHasDate) return -1;
				return (a.publishedAt - b.publishedAt) * direction || a.index - b.index;
			})
			.map(({ item }) => item);
	}

	async function fetchPlaylistMetadata() {
		if (!detectedPlaylistId) return;
		fetchingPlaylist = true;
		playlistError = '';
		playlistNormalizeError = '';
		playlistMeta = null;
		try {
			const res = await fetch(
				`/api/admin/youtube-playlist-metadata?playlistId=${encodeURIComponent(detectedPlaylistId)}`
			);
			if (!res.ok) {
				const body: unknown = await res.json().catch(() => ({}));
				const msg =
					body !== null && typeof body === 'object' && 'message' in body
						? String((body as { message: unknown }).message)
						: '';
				throw new Error(msg || `HTTP ${res.status}`);
			}
			const data = (await res.json()) as PlaylistMeta;
			playlistMeta = data;
			seasonDrafts = [
				{
					playlistId: data.playlistId || detectedPlaylistId,
					customName: seasonDrafts[0]?.customName ?? '',
					episodeOrder: seasonDrafts[0]?.episodeOrder ?? 'playlist',
					excludedVideoIds: seasonDrafts[0]?.excludedVideoIds ?? []
				},
				...seasonDrafts.slice(1)
			];
			// Pre-fill series fields
			seriesTitle = data.title || seriesTitle;
			seriesDescription = cleanImportedDescription(data.description ?? '');
			seriesYear = data.year || '';
			seriesCreators = data.channelName || '';
			if (!seriesSlugTouched) {
				seriesSlug = seriesYear ? `${slugify(seriesTitle)}-${seriesYear}` : slugify(seriesTitle);
				if (!seriesGeneratedPosterPreviewUrl) {
					seriesPosterFilename = seriesSlug ? `${seriesSlug}.webp` : '';
					seriesPosterUrl = seriesSlug ? `/images/posters/${seriesSlug}.webp` : '';
				}
			}
			playlistFetched = true;
			if (submission && previewItems[0] && seriesSlug && !seriesGeneratedPosterPreviewUrl) {
				void generateSeriesPoster(submission.id);
			}
		} catch (err: unknown) {
			playlistError = err instanceof Error ? err.message : 'Failed to fetch playlist metadata';
			fetchingPlaylist = false;
			return;
		}
		fetchingPlaylist = false;

		// Extract credits independently of the original playlist description.
		const meta = playlistMeta;
		if (!meta) return;
		const descriptions = meta.items.map((i) => i.description ?? '').filter(Boolean);
		const titles = meta.items.map((i) => i.title).filter(Boolean);
		if (descriptions.length === 0 && titles.length === 0) return;

		normalizingPlaylist = true;
		try {
			const normRes = await fetch('/api/admin/normalize-playlist-metadata', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					playlistTitle: meta.title,
					channelName: meta.channelName,
					episodeTitles: titles,
					episodeDescriptions: descriptions
				})
			});
			if (!normRes.ok) {
				const body: unknown = await normRes.json().catch(() => ({}));
				const msg =
					body !== null && typeof body === 'object' && 'message' in body
						? String((body as { message: unknown }).message)
						: '';
				throw new Error(msg || `HTTP ${normRes.status}`);
			}
			const normalized = (await normRes.json()) as {
				creators?: string[];
				athletes?: string[];
			};
			if (normalized.creators?.length) {
				const all = uniqueList([meta.channelName, ...normalized.creators].filter(Boolean));
				seriesCreators = all.join(', ');
			}
			if (normalized.athletes?.length) seriesStarring = normalized.athletes.join(', ');
		} catch (err: unknown) {
			playlistNormalizeError =
				(err instanceof Error ? err.message : 'AI normalization failed') +
				' — you can fill these fields manually.';
		} finally {
			normalizingPlaylist = false;
		}
	}

	async function generateSeriesPoster(submissionId?: string) {
		if (generatingSeriesPoster || uploadingSeriesPoster) return;
		const firstVideoId = previewItems[0]?.id ?? '';
		const firstThumb = previewItems[0]?.thumbnail ?? '';
		if (!firstVideoId && !firstThumb) {
			seriesPosterGenerationError = 'No thumbnail available — load a playlist first.';
			return;
		}
		const filename = seriesPosterFilename.trim() || seriesSlug.trim();
		if (!filename) {
			seriesPosterGenerationError = 'Set a poster filename or slug before generating.';
			return;
		}
		const filenameNoExtension = filename.replace(/\.webp$/i, '');
		generatingSeriesPoster = true;
		seriesPosterGenerationError = '';
		seriesGeneratedPosterSourceLabel = '';
		try {
			const requestBody: Record<string, unknown> = {
				slug: filenameNoExtension,
				title: seriesTitle.trim(),
				includeTitle: seriesIncludeTitleInPoster,
				submissionId
			};
			if (firstVideoId) {
				requestBody.videoId = firstVideoId;
			} else {
				requestBody.thumbnailUrl = firstThumb;
			}
			usePoster(await requestPoster(requestBody), true);
		} catch (err: unknown) {
			seriesPosterGenerationError =
				err instanceof Error ? err.message : 'Failed to generate poster from thumbnail.';
		} finally {
			generatingSeriesPoster = false;
		}
	}

	async function generateSeriesBlurhash() {
		if (!seriesPosterUrl) {
			seriesBlurhashError = 'Set a poster URL first.';
			return;
		}
		generatingSeriesBlurhash = true;
		seriesBlurhashError = '';
		try {
			const url = seriesPosterUrl.startsWith('/')
				? new URL(seriesPosterUrl, window.location.origin).toString()
				: seriesPosterUrl;
			const res = await fetch(`/api/admin/blurhash?url=${encodeURIComponent(url)}`);
			if (!res.ok) {
				const body: unknown = await res.json().catch(() => ({}));
				const msg =
					body !== null && typeof body === 'object' && 'message' in body
						? String((body as { message: unknown }).message)
						: '';
				throw new Error(msg || `HTTP ${res.status}`);
			}
			const data = await res.json();
			seriesBlurhash = data.blurhash || '';
		} catch (err: unknown) {
			seriesBlurhashError =
				(err instanceof Error ? err.message : 'Failed') +
				' — you can save without a blurhash or enter one manually.';
		} finally {
			generatingSeriesBlurhash = false;
		}
	}

	function splitCommaList(value: string): string[] {
		return value
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);
	}

	function activeToken(value: string): string {
		const parts = value.split(',');
		return (parts[parts.length - 1] ?? '').trim();
	}

	function replaceActiveToken(list: string, nextToken: string): string {
		const parts = list.split(',');
		parts[parts.length - 1] = ` ${nextToken}`;
		return parts
			.join(',')
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean)
			.join(', ');
	}

	function uniqueList(values: string[]): string[] {
		const seen = new Set<string>();
		const out: string[] = [];
		for (const v of values) {
			const key = v.trim().toLowerCase();
			if (!key) continue;
			if (seen.has(key)) continue;
			seen.add(key);
			out.push(v.trim());
		}
		return out;
	}

	async function fetchPeopleSuggestions(opts: {
		role: 'creator' | 'athlete';
		query: string;
		signal: AbortSignal;
	}): Promise<string[]> {
		const res = await fetch(
			`/api/admin/people-suggest?role=${encodeURIComponent(opts.role)}&q=${encodeURIComponent(opts.query)}`,
			{ signal: opts.signal }
		);
		if (!res.ok) return [];
		const body = (await res.json()) as { results?: Array<{ name?: unknown }> };
		const names = Array.isArray(body?.results)
			? body.results
					.map((r) => (typeof r?.name === 'string' ? r.name : ''))
					.filter(Boolean)
			: [];
		return uniqueList(names);
	}

	async function normalizeVideoMetadata(input: {
		title: string;
		description: string;
		author: string;
		provider: 'youtube' | 'vimeo';
	}): Promise<{ creators: string[]; athletes: string[] } | null> {
		const res = await fetch('/api/admin/normalize-video-metadata', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(input)
		});
		if (!res.ok) return null;
		const body = (await res.json()) as {
			creators?: unknown;
			athletes?: unknown;
		};

		const creators = Array.isArray(body.creators)
			? body.creators.map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean)
			: [];
		const athletes = Array.isArray(body.athletes)
			? body.athletes.map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean)
			: [];

		return {
			creators: uniqueList(creators),
			athletes: uniqueList(athletes)
		};
	}


	function updatePosterUrlFromSlug() {
		if (posterTouched) return;
		const s = slug.trim();
		posterFilename = s ? `${s}.webp` : '';
		posterUrl = s ? `/images/posters/${s}.webp` : '';
	}

	function updatePosterUrlFromFilename() {
		const fn = posterFilename.trim();
		posterUrl = fn ? `/images/posters/${fn}` : '';
	}

	function isHttpUrl(value: string): boolean {
		return /^https?:\/\//i.test(value.trim());
	}

	function isLocalAssetPath(value: string): boolean {
		return /^\//.test(value.trim());
	}

	function isUsableImageSource(value: string): boolean {
		const trimmed = value.trim();
		if (!trimmed) return false;
		return isHttpUrl(trimmed) || isLocalAssetPath(trimmed);
	}

	function toAbsoluteUrl(value: string): string {
		const trimmed = value.trim();
		if (!trimmed) return '';
		if (isHttpUrl(trimmed)) return trimmed;
		if (isLocalAssetPath(trimmed)) {
			if (typeof window === 'undefined') return trimmed;
			return new URL(trimmed, window.location.origin).toString();
		}
		return trimmed;
	}

	function updateYouTubeThumbFromVideoId(idRaw: string) {
		const id = idRaw.trim();
		if (!isYouTubeVideoId(id)) {
			youtubeThumbUrl = '';
			youtubeThumbCandidates = [];
			youtubeThumbIndex = 0;
			youtubeThumbFailed = false;
			lastThumbVideoId = '';
			return;
		}
		youtubeThumbCandidates = getYouTubeThumbnailCandidates(id);
		youtubeThumbIndex = 0;
		youtubeThumbUrl = youtubeThumbCandidates[0] ?? '';
		youtubeThumbFailed = false;
		lastThumbVideoId = id;
	}

	function handleYouTubeThumbError() {
		const next = youtubeThumbIndex + 1;
		if (next >= youtubeThumbCandidates.length) {
			youtubeThumbFailed = true;
			return;
		}
		youtubeThumbIndex = next;
		youtubeThumbUrl = youtubeThumbCandidates[next] ?? '';
	}

	function handleYouTubeThumbLoad(event: Event) {
		const img = event.currentTarget;
		if (!(img instanceof HTMLImageElement)) return;
		if (isLikelyMissingYouTubeThumbnail(img.naturalWidth, img.naturalHeight)) {
			handleYouTubeThumbError();
		}
	}

	$effect(() => {
		const id = videoId.trim();
		if (id === lastThumbVideoId) return;
		updateYouTubeThumbFromVideoId(id);
	});

	function slugify(text: string): string {
		return text
			.toString()
			.normalize('NFKD')
			.replace(/[\u0300-\u036f]/g, '')
			.toLowerCase()
			.replace(/&/g, ' and ')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/(^-|-$)+/g, '')
			.replace(/-{2,}/g, '-');
	}

	function updateSlug() {
		if (!slugTouched) {
			slug = year ? `${slugify(title)}-${year}` : slugify(title);
		}
		updatePosterUrlFromSlug();
	}

	function extractVideoId(url: string): string | null {
		const trimmed = url.trim();
		if (!trimmed) return null;
		try {
			const u = new URL(trimmed);
			const host = u.hostname.toLowerCase();
			if (host === 'youtu.be') {
				return u.pathname.replace(/^\/+/, '').split('/')[0] || null;
			}
			if (
				host === 'youtube.com' || host.endsWith('.youtube.com') ||
				host === 'youtube-nocookie.com' || host.endsWith('.youtube-nocookie.com')
			) {
				if (u.pathname === '/watch') return u.searchParams.get('v');
				const m = u.pathname.match(/^\/(?:embed|shorts|v)\/([^/?#]+)/i);
				if (m) return m[1] || null;
			}
		} catch {
			// not a URL — try raw video ID
		}
		// Accept raw 11-char video ID
		if (isYouTubeVideoId(trimmed)) return trimmed;
		return null;
	}

	function extractVimeoId(url: string): string | null {
		const trimmed = url.trim();
		if (!trimmed) return null;

		if (/^\d+$/.test(trimmed)) return trimmed;

		const rawInput = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
			? trimmed
			: /^([\w-]+\.)+vimeo\.com/i.test(trimmed)
				? `https://${trimmed}`
				: trimmed;

		try {
			const u = new URL(rawInput);
			const host = u.hostname.toLowerCase();
			if (host !== 'vimeo.com' && !host.endsWith('.vimeo.com')) return null;

			const clipId = u.searchParams.get('clip_id')?.trim();
			if (clipId && /^\d+$/.test(clipId)) return clipId;

			const parts = u.pathname.split('/').filter(Boolean);
			for (let i = parts.length - 1; i >= 0; i--) {
				const segment = parts[i] ?? '';
				if (/^\d+$/.test(segment)) return segment;
			}
		} catch {
			// not a URL
		}

		return null;
	}

	type ParsedSource =
		| {
				provider: 'youtube' | 'vimeo';
				id: string;
				externalUrl: string;
		  }
		| {
				provider: 'hls' | 'bunny' | 'direct';
				streamUrl: string;
				externalUrl: string;
		  };

	function detectStreamProvider(url: string): 'hls' | 'bunny' | 'direct' {
		const trimmed = url.trim();
		if (/\.m3u8(?:$|[?#])/i.test(trimmed)) return 'hls';
		if (/(bunnycdn|b-cdn|mediadelivery|bunny)/i.test(trimmed)) return 'bunny';
		return 'direct';
	}

	function parseSource(url: string): ParsedSource | null {
		const ytId = extractVideoId(url);
		if (ytId) {
			return {
				provider: 'youtube',
				id: ytId,
				externalUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}`
			};
		}

		const vmId = extractVimeoId(url);
		if (vmId) {
			return {
				provider: 'vimeo',
				id: vmId,
				externalUrl: `https://vimeo.com/${encodeURIComponent(vmId)}`
			};
		}

		if (isHttpUrl(url)) {
			const trimmed = url.trim();
			return {
				provider: detectStreamProvider(trimmed),
				streamUrl: trimmed,
				externalUrl: trimmed
			};
		}

		return null;
	}

	async function generatePosterFromThumbnail(submissionId?: string) {
		if (generatingPoster || uploadingPoster) return;
		const hasYouTube = isYouTubeVideoId(videoId);
		const hasVimeo = vimeoId.trim().length > 0;
		const hasManualThumbnail = isUsableImageSource(thumbnailUrl);

		if (!hasYouTube && !hasVimeo && !hasManualThumbnail) {
			posterGenerationError =
				'Set a valid YouTube/Vimeo video ID, or provide a thumbnail URL first.';
			return;
		}

		const filename = posterFilename.trim() || slug.trim();
		if (!filename) {
			posterGenerationError = 'Set a poster filename or slug before generating a poster.';
			return;
		}

		const filenameNoExtension = filename.replace(/\.webp$/i, '');

		generatingPoster = true;
		posterGenerationError = '';
		generatedPosterSourceLabel = '';

		try {
			const requestBody: Record<string, unknown> = {
				slug: filenameNoExtension,
				title: title.trim(),
				includeTitle: includeTitleInPosterPrompt,
				submissionId
			};

			if (hasYouTube) {
				requestBody.videoId = videoId.trim();
			} else if (hasManualThumbnail) {
				requestBody.thumbnailUrl = toAbsoluteUrl(thumbnailUrl);
			} else if (hasVimeo) {
				const sourceThumb =
					(vimeoThumbUrl.trim() && toAbsoluteUrl(vimeoThumbUrl)) ||
					(isUsableImageSource(posterUrl) ? toAbsoluteUrl(posterUrl) : '');
				if (!sourceThumb) {
					throw new Error('Load Vimeo metadata first so a thumbnail can be used for poster generation.');
				}
				requestBody.thumbnailUrl = sourceThumb;
			}

			usePoster(await requestPoster(requestBody), false);
		} catch (err: unknown) {
			posterGenerationError =
				err instanceof Error ? err.message : 'Failed to generate poster from thumbnail.';
		} finally {
			generatingPoster = false;
		}
	}

	async function fetchMetadata() {
		const source = parseSource(sourceUrl);
		if (!source) {
			metaError =
				'Could not extract a valid source. Paste a YouTube/Vimeo URL or an HLS/Bunny stream URL.';
			return;
		}

		if (source.provider === 'hls' || source.provider === 'bunny' || source.provider === 'direct') {
			provider = source.provider;
			externalUrl = source.externalUrl;
			streamUrl = source.streamUrl;
			videoId = '';
			vimeoId = '';
			youtubeThumbUrl = '';
			youtubeThumbCandidates = [];
			youtubeThumbIndex = 0;
			youtubeThumbFailed = false;
			vimeoThumbUrl = '';
			vimeoThumbFailed = false;
			metaError = '';
			metaFetched = true;
			return;
		}

		if (!("id" in source)) {
			metaError = 'Could not extract a valid YouTube or Vimeo video ID from this URL.';
			return;
		}

		fetchingMeta = true;
		metaError = '';
		try {
			const endpoint =
				source.provider === 'youtube' ? '/api/admin/youtube-metadata' : '/api/admin/vimeo-metadata';
			const res = await fetch(`${endpoint}?videoId=${encodeURIComponent(source.id)}`);
			if (!res.ok) {
				const body: unknown = await res.json().catch(() => ({}));
				const msg =
					body !== null && typeof body === 'object' && 'message' in body
						? String((body as { message: unknown }).message)
						: '';
				throw new Error(msg || `HTTP ${res.status}`);
			}
			const data = await res.json();
			title = data.title || title;
			const rawDescription = typeof data.description === 'string' ? data.description : '';
			description = cleanImportedDescription(rawDescription);
			const rawAuthor = typeof data.author === 'string' ? data.author : '';

			let normalized: { creators: string[]; athletes: string[] } | null = null;
			if (rawDescription) {
				try {
					normalized = await normalizeVideoMetadata({
						title,
						description: rawDescription,
						author: rawAuthor,
						provider: source.provider
					});
				} catch {
					// Credit lookup is optional.
				}
			}

			year = data.year || '';
			duration = data.duration || '';
			creators = uniqueList([rawAuthor, ...(normalized?.creators ?? [])]).join(', ');
			starring = uniqueList(normalized?.athletes ?? []).join(', ');
			if (source.provider === 'youtube') {
				provider = source.provider;
				externalUrl = source.externalUrl;
				streamUrl = '';
				videoId = data.videoId || source.id;
				vimeoId = '';
				vimeoThumbUrl = '';
				vimeoThumbFailed = false;
			} else {
				provider = '';
				externalUrl = '';
				streamUrl = '';
				vimeoId = data.videoId || source.id;
				videoId = '';
				const thumbUrl = typeof data.thumbnailUrl === 'string' ? data.thumbnailUrl.trim() : '';
				vimeoThumbUrl = thumbUrl;
				thumbnailUrl = thumbUrl;
				vimeoThumbFailed = false;
			}
			if (!slugTouched) {
				slug = year ? `${slugify(title)}-${year}` : slugify(title);
			}
			updatePosterUrlFromSlug();
			metaFetched = true;
			if (submission && slug && !posterTouched && (isYouTubeVideoId(videoId) || (vimeoId && thumbnailUrl))) {
				void generatePosterFromThumbnail(submission.id);
			}
		} catch (err: unknown) {
			metaError = err instanceof Error ? err.message : 'Failed to fetch metadata';
		} finally {
			fetchingMeta = false;
		}
	}

	async function generateBlurhash() {
		if (!posterUrl) {
			blurhashError = 'Set a poster URL first.';
			return;
		}
		generatingBlurhash = true;
		blurhashError = '';
		try {
			const url = posterUrl.startsWith('/')
				? new URL(posterUrl, window.location.origin).toString()
				: posterUrl;
			const res = await fetch(`/api/admin/blurhash?url=${encodeURIComponent(url)}`);
			if (!res.ok) {
				const body: unknown = await res.json().catch(() => ({}));
				const msg =
					body !== null && typeof body === 'object' && 'message' in body
						? String((body as { message: unknown }).message)
						: '';
				throw new Error(msg || `HTTP ${res.status}`);
			}
			const data = await res.json();
			blurhash = data.blurhash || '';
		} catch (err: unknown) {
			blurhashError =
				(err instanceof Error ? err.message : 'Failed') +
				' — you can save without a blurhash or enter one manually.';
		} finally {
			generatingBlurhash = false;
		}
	}

	$effect(() => {
		const q = activeToken(creators);
		creatorsSuggestError = '';
		if (!creatorsSuggestOpen || q.length < 2) {
			creatorsSuggestions = [];
			creatorsSuggestLoading = false;
			creatorsSuggestAbort?.abort();
			creatorsSuggestAbort = null;
			return;
		}

		creatorsSuggestAbort?.abort();
		const controller = new AbortController();
		creatorsSuggestAbort = controller;
		creatorsSuggestLoading = true;

		const handle = setTimeout(async () => {
			try {
				const suggestions = await fetchPeopleSuggestions({
					role: 'creator',
					query: q,
					signal: controller.signal
				});
				const existing = splitCommaList(creators).map((s) => s.toLowerCase());
				creatorsSuggestions = suggestions.filter((s) => !existing.includes(s.toLowerCase()));
			} catch (err: unknown) {
				if (err instanceof DOMException && err.name === 'AbortError') return;
				creatorsSuggestError = 'Failed to load suggestions.';
				creatorsSuggestions = [];
			} finally {
				if (!controller.signal.aborted) creatorsSuggestLoading = false;
			}
		}, 160);

		return () => {
			clearTimeout(handle);
			controller.abort();
		};
	});

	$effect(() => {
		const q = activeToken(starring);
		starringSuggestError = '';
		if (!starringSuggestOpen || q.length < 2) {
			starringSuggestions = [];
			starringSuggestLoading = false;
			starringSuggestAbort?.abort();
			starringSuggestAbort = null;
			return;
		}

		starringSuggestAbort?.abort();
		const controller = new AbortController();
		starringSuggestAbort = controller;
		starringSuggestLoading = true;

		const handle = setTimeout(async () => {
			try {
				const suggestions = await fetchPeopleSuggestions({
					role: 'athlete',
					query: q,
					signal: controller.signal
				});
				const existing = splitCommaList(starring).map((s) => s.toLowerCase());
				starringSuggestions = suggestions.filter((s) => !existing.includes(s.toLowerCase()));
			} catch (err: unknown) {
				if (err instanceof DOMException && err.name === 'AbortError') return;
				starringSuggestError = 'Failed to load suggestions.';
				starringSuggestions = [];
			} finally {
				if (!controller.signal.aborted) starringSuggestLoading = false;
			}
		}, 160);

		return () => {
			clearTimeout(handle);
			controller.abort();
		};
	});

	function applyCreatorSuggestion(name: string) {
		creators = replaceActiveToken(creators, name);
		creatorsSuggestOpen = false;
		creatorsSuggestions = [];
	}

	function applyStarringSuggestion(name: string) {
		starring = replaceActiveToken(starring, name);
		starringSuggestOpen = false;
		starringSuggestions = [];
	}
</script>

<div class="mx-auto w-full max-w-4xl px-6 pt-20 pb-16">
	<!-- Header -->
	<div class="jf-surface rounded-3xl p-6 md:p-8">
		<p class="jf-label">Admin desk</p>
		<h1 class="mt-2 text-3xl font-semibold text-white">Add New Film</h1>
		<p class="mt-2 text-sm text-white/60">
			Paste a YouTube or Vimeo URL to auto-populate metadata, then review and save. Paste a YouTube
			playlist URL to create a series instead. You can also paste an HLS/Bunny stream URL for manual entries.
		</p>
	</div>

	{#if submission}
		<div class="jf-surface-soft mt-6 rounded-xl p-4 text-sm">
			<p>Approved submission. Save this entry to move it to Added to catalog.</p>
			{#if submission.sourceNote}
				<p class="mt-2 break-words whitespace-pre-wrap text-white/70">{submission.sourceNote}</p>
			{/if}
			<a class="mt-2 inline-block underline underline-offset-4" href={`${localizeHref('/submissions')}?status=approved`}
				>Back to approved submissions</a
			>
		</div>
	{/if}

	<!-- Action error (from form submission) -->
	{#if form?.message}
		<div class="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
			{form.message}
		</div>
	{/if}

	<!-- Step 1: Source URL -->
	<div class="jf-surface-soft mt-6 rounded-2xl p-5">
		<div class="mb-4 text-sm font-medium text-white/80">
			Step 1 — Paste a YouTube, Vimeo, or playlist URL
		</div>
		<div class="flex gap-2">
			<input
				type="url"
				placeholder="YouTube/Vimeo/playlist URL, or HLS/Bunny stream URL"
				bind:value={sourceUrl}
				oninput={() => {
					const pid = extractPlaylistId(sourceUrl);
					detectedPlaylistId = pid ?? '';
					if (!pid) {
						playlistMeta = null;
						playlistFetched = false;
						playlistError = '';
						seasonDrafts = [];
					}
				}}
				onkeydown={(e) => {
					if (e.key !== 'Enter') return;
					if (detectedPlaylistId) fetchPlaylistMetadata();
					else fetchMetadata();
				}}
				class="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
			/>
			{#if detectedPlaylistId}
				<button
					type="button"
					onclick={fetchPlaylistMetadata}
					disabled={fetchingPlaylist}
					class="inline-flex items-center justify-center rounded-xl bg-[#e50914] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#ff1a27] disabled:cursor-not-allowed disabled:opacity-50"
				>
					{fetchingPlaylist ? 'Fetching…' : 'Load Playlist'}
				</button>
			{:else}
				<button
					type="button"
					onclick={fetchMetadata}
					disabled={fetchingMeta || !sourceUrl.trim()}
					class="inline-flex items-center justify-center rounded-xl bg-[#e50914] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#ff1a27] disabled:cursor-not-allowed disabled:opacity-50"
				>
					{fetchingMeta ? 'Fetching…' : 'Fetch Metadata'}
				</button>
			{/if}
		</div>
	{#if detectedPlaylistId && !playlistFetched && !fetchingPlaylist}
			<p class="mt-2 text-xs text-blue-300">
				▶ Playlist detected — click "Load Playlist" to preview episodes.
			</p>
		{/if}
		{#if metaError}
			<p class="mt-2 text-xs text-red-300">{metaError}</p>
		{/if}
		{#if playlistError}
			<p class="mt-2 text-xs text-red-300">{playlistError}</p>
		{/if}
		{#if metaFetched && !metaError}
			<p class="mt-2 text-xs text-green-300">✓ Source loaded — review and edit below.</p>
		{/if}
		{#if playlistFetched && !playlistError}
			{#if normalizingPlaylist}
				<p class="mt-2 text-xs text-white/50">Finding creator and athlete credits…</p>
			{:else}
				<p class="mt-2 text-xs text-green-300">
					✓ Playlist loaded — {playlistMeta?.videoCount ?? 0} episode(s) found. Fill in the details below.
				</p>
			{/if}
		{/if}
		{#if playlistNormalizeError}
			<p class="mt-2 text-xs text-yellow-300">{playlistNormalizeError}</p>
		{/if}
	</div>

	<!-- Playlist → Series form -->
	{#if detectedPlaylistId && playlistFetched && playlistMeta}
		<form method="POST" action={`?/savePlaylistSeries${submissionQuery}`} use:enhance class="mt-6 space-y-5">
			<input
				type="hidden"
				name="seasons_json"
				value={JSON.stringify(seasonDrafts)}
			/>
			<input type="hidden" name="thumbnail" value={seriesPosterUrl} />
			<input type="hidden" name="paid" value={seriesPaid ? 'true' : 'false'} />

			<!-- Episode preview -->
			<div class="jf-surface-soft rounded-2xl p-5">
				<div class="mb-3 text-sm font-medium text-white/80">Playlist Preview</div>
				<div class="mb-3 flex items-center gap-3">
					<span
						class="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/60"
					>
						{previewItems.length} of {playlistMeta.videoCount} episode{playlistMeta.videoCount === 1 ? '' : 's'} selected
					</span>
					{#if playlistMeta.channelName}
						<span class="text-xs text-white/40">{playlistMeta.channelName}</span>
					{/if}
				</div>
				{#if orderedPlaylistItems.length > 0}
					<div class="max-h-[32rem] space-y-1.5 overflow-y-auto pr-1">
						{#each orderedPlaylistItems as item (item.id)}
							{@const episodeNumber = previewEpisodeNumbers.get(item.id)}
							<label class={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 transition ${episodeNumber ? 'bg-white/[0.03]' : 'bg-white/[0.015] opacity-50'}`}>
								<input
									type="checkbox"
									checked={Boolean(episodeNumber)}
									onchange={(event) =>
										setEpisodeIncluded(item.id, event.currentTarget.checked)}
									class="h-4 w-4 shrink-0 accent-[#e50914]"
								/>
								{#if item.thumbnail}
									<img
										src={item.thumbnail}
										alt=""
										class="h-9 w-16 shrink-0 rounded-md object-cover"
									/>
								{/if}
								<span class="min-w-0 truncate text-sm text-white/70"
									><span class="mr-2 text-white/30">{episodeNumber ? `${episodeNumber}.` : 'Skip'}</span>{item.title}</span
								>
							</label>
						{/each}
					</div>
				{/if}
			</div>

			<!-- Series basic info -->
			<div class="jf-surface-soft rounded-2xl p-5">
				<div class="mb-4 text-sm font-medium text-white/80">Series Info</div>
				<div class="space-y-4">
					<label class="block space-y-1.5">
						<span class="text-xs text-white/60">Title <span class="text-red-400">*</span></span>
						<input
							type="text"
							name="title"
							required
							bind:value={seriesTitle}
							oninput={updateSeriesSlug}
							placeholder="Series title"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
					</label>

					<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
						<label class="block space-y-1.5">
							<span class="text-xs text-white/60">Year</span>
							<input
								type="text"
								name="year"
								bind:value={seriesYear}
								oninput={updateSeriesSlug}
								placeholder="e.g. 2024"
								class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
							/>
						</label>

						<label class="block space-y-1.5">
							<span class="text-xs text-white/60">Slug</span>
							<input
								type="text"
								name="slug"
								bind:value={seriesSlug}
								oninput={() => {
									seriesSlugTouched = true;
									if (seriesGeneratedPosterPreviewUrl) return;
									seriesPosterFilename = seriesSlug ? `${seriesSlug}.webp` : '';
									seriesPosterUrl = seriesSlug ? `/images/posters/${seriesSlug}.webp` : '';
								}}
								placeholder="auto-generated from title"
								class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 font-mono text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
							/>
						</label>
					</div>

					<label class="block space-y-1.5">
						<span class="text-xs text-white/60">Description</span>
						<textarea
							name="description"
							rows="3"
							bind:value={seriesDescription}
							placeholder="Series description"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						></textarea>
					</label>

					<div class="space-y-3">
						<div class="flex items-center justify-between">
							<span class="text-xs text-white/60">Seasons & playlist IDs</span>
							<button
								type="button"
								onclick={addSeasonDraft}
								class="inline-flex items-center justify-center rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-xs text-white/80 transition hover:bg-white/10"
							>
								Add Season
							</button>
						</div>
						{#if seasonDrafts.length === 0}
							<p class="text-xs text-white/40">
								Load a playlist above to prefill Season 1.
							</p>
						{:else}
							<div class="space-y-3">
								{#each seasonDrafts as season, index (index)}
									<div class="rounded-xl border border-white/10 bg-white/[0.03] p-3">
										<div class="mb-2 flex items-center justify-between">
											<span class="text-xs text-white/50">Season {index + 1}</span>
											{#if seasonDrafts.length > 1}
												<button
													type="button"
													onclick={() => removeSeasonDraft(index)}
													class="text-xs text-red-300 transition hover:text-red-200"
												>
													Remove
												</button>
											{/if}
										</div>
										<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
											<label class="block space-y-1.5">
												<span class="text-xs text-white/60">Playlist URL or ID <span class="text-red-400">*</span></span>
												<input
													type="text"
													value={season.playlistId}
													oninput={(e) =>
														updateSeasonDraftPlaylist(index, (e.currentTarget as HTMLInputElement).value)}
													placeholder="PL... or https://www.youtube.com/playlist?list=..."
													class="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
												/>
											</label>
											<label class="block space-y-1.5">
												<span class="text-xs text-white/60">Season name <span class="text-white/30">(optional)</span></span>
												<input
													type="text"
													value={season.customName}
													oninput={(e) =>
														updateSeasonDraftName(index, (e.currentTarget as HTMLInputElement).value)}
													placeholder="e.g. Season 1, Qualifiers"
													class="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
												/>
											</label>
											<label class="block space-y-1.5">
												<span class="text-xs text-white/60">Episode order</span>
												<select
													value={season.episodeOrder}
													onchange={(e) =>
														updateSeasonDraftOrder(
															index,
															(e.currentTarget as HTMLSelectElement).value as EpisodeOrder
														)}
													class="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-white focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
												>
													<option value="playlist" class="bg-zinc-900">As listed on YouTube</option>
													<option value="reverse" class="bg-zinc-900">Reverse YouTube order</option>
													<option value="oldest" class="bg-zinc-900">Oldest published first</option>
													<option value="newest" class="bg-zinc-900">Newest published first</option>
												</select>
											</label>
										</div>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</div>
			</div>

			<!-- Poster / Blurhash -->
			<div class="jf-surface-soft rounded-2xl p-5">
				<div class="mb-4 text-sm font-medium text-white/80">Poster</div>
				<div class="space-y-3">
					<div class="space-y-1.5">
						<span class="text-xs text-white/60">Thumbnail Preview</span>
						{#if previewItems[0]?.thumbnail}
							<img
								src={previewItems[0].thumbnail}
								alt="Episode 1 thumbnail"
								class="mb-3 aspect-video w-full max-w-md rounded-lg border border-white/10 object-cover"
							/>
						{/if}
						<p class="text-xs text-white/50">Poster will be generated from the first episode's thumbnail.</p>
					</div>

					<label class="block space-y-1.5">
						<span class="text-xs text-white/60">Filename</span>
						<input
							type="text"
							bind:value={seriesPosterFilename}
							oninput={() => {
								seriesPosterUrl = seriesPosterFilename
									? `/images/posters/${seriesPosterFilename}`
									: '';
								seriesGeneratedPosterPreviewUrl = '';
								seriesGeneratedPosterSourceLabel = '';
							}}
							onblur={() => {
								if (seriesPosterFilename && !/\.webp$/i.test(seriesPosterFilename.trim())) {
									seriesPosterFilename = `${seriesPosterFilename.trim()}.webp`;
									seriesPosterUrl = `/images/posters/${seriesPosterFilename}`;
								}
							}}
							placeholder="e.g. my-series-2024.webp"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 font-mono text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
						<p class="text-xs text-white/50">Filename for generated poster (no path needed)</p>
					</label>

					<label class="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
						<button
							type="button"
							role="checkbox"
							aria-checked={seriesIncludeTitleInPoster}
							aria-label="Include series title in poster generation"
							onclick={() => (seriesIncludeTitleInPoster = !seriesIncludeTitleInPoster)}
							class={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none ${seriesIncludeTitleInPoster ? 'bg-[#e50914]' : 'bg-white/20'}`}
						>
							<span class={`pointer-events-none block h-4 w-4 rounded-full bg-white shadow-lg ring-0 transition-transform ${seriesIncludeTitleInPoster ? 'translate-x-4' : 'translate-x-0'}`}></span>
						</button>
						<div class="space-y-0.5">
							<span class="block text-sm text-white/80">Add series title to generated poster</span>
							<p class="text-xs text-white/50">When enabled, the poster prompt will include the title.</p>
						</div>
					</label>

					<div class="flex flex-wrap items-center gap-2">
						<button
							type="button"
							onclick={() => generateSeriesPoster()}
							disabled={generatingSeriesPoster || uploadingSeriesPoster || !previewItems[0] || (!seriesSlug.trim() && !seriesPosterFilename.trim())}
							class="inline-flex items-center justify-center rounded-xl bg-[#e50914] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#ff1a27] disabled:cursor-not-allowed disabled:opacity-40"
						>
							{generatingSeriesPoster ? 'Generating Poster…' : 'Generate Poster From Thumbnail'}
						</button>
						<label class="cursor-pointer rounded-xl border border-white/20 px-4 py-2 text-xs font-medium text-white focus-within:ring-2 focus-within:ring-white/60 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-40">
							{uploadingSeriesPoster ? 'Uploading Poster…' : 'Upload Poster'}
							<input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" disabled={generatingSeriesPoster || uploadingSeriesPoster || !seriesSlug} onchange={(event) => uploadPosterFile(event, true)} />
						</label>
						{#if seriesGeneratedPosterSourceLabel}
							<span class="text-xs text-white/55">{seriesGeneratedPosterSourceLabel}</span>
						{/if}
					</div>
					{#if seriesPosterGenerationError}
						<p class="text-xs text-yellow-300">{seriesPosterGenerationError}</p>
					{/if}
					{#if seriesGeneratedPosterPreviewUrl}
						<div class="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
							<p class="text-xs text-white/60">Poster preview</p>
							<img
								src={seriesGeneratedPosterPreviewUrl}
								alt="Poster preview"
								class="aspect-[2/3] w-full max-w-xs rounded-lg border border-white/10 object-cover"
							/>
						</div>
					{/if}

					<div class="flex items-center gap-2">
						<input
							type="text"
							name="blurhash"
							bind:value={seriesBlurhash}
							placeholder="Blurhash string (optional)"
							class="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 font-mono text-xs text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
						<button
							type="button"
							onclick={generateSeriesBlurhash}
							disabled={generatingSeriesBlurhash || !seriesPosterUrl}
							class="inline-flex items-center justify-center rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-xs font-medium text-white/80 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
						>
							{generatingSeriesBlurhash ? 'Generating…' : 'Generate Blurhash'}
						</button>
					</div>
					{#if seriesBlurhashError}
						<p class="text-xs text-yellow-300">{seriesBlurhashError}</p>
					{/if}
				</div>
			</div>

			<!-- Cast & Crew -->
			<div class="jf-surface-soft rounded-2xl p-5">
				<div class="mb-4 text-sm font-medium text-white/80">Cast & Crew</div>
				<div class="space-y-4">
					<label class="block space-y-1.5">
						<span class="text-xs text-white/60">Creators (comma-separated)</span>
						<input
							type="text"
							name="creators"
							bind:value={seriesCreators}
							placeholder="e.g. Channel Name, Director"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
					</label>
					<label class="block space-y-1.5">
						<span class="text-xs text-white/60">Starring / Athletes (comma-separated)</span>
						<input
							type="text"
							name="starring"
							bind:value={seriesStarring}
							placeholder="e.g. Athlete One, Athlete Two"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
					</label>
					<label class="flex items-center gap-3">
						<button
							type="button"
							role="checkbox"
							aria-checked={seriesPaid}
							aria-label="Paid content"
							onclick={() => (seriesPaid = !seriesPaid)}
							class={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none ${seriesPaid ? 'bg-[#e50914]' : 'bg-white/20'}`}
						>
							<span
								class={`pointer-events-none block h-4 w-4 rounded-full bg-white shadow-lg ring-0 transition-transform ${seriesPaid ? 'translate-x-4' : 'translate-x-0'}`}
							></span>
						</button>
						<span class="text-sm text-white/80">Paid content</span>
					</label>
				</div>
			</div>

			<!-- Save -->
			<div class="flex items-center justify-end gap-3 pt-2">
				{#if normalizingPlaylist}
					<span class="text-xs text-white/40">Finding credits…</span>
				{/if}
				<button
					type="submit"
					disabled={normalizingPlaylist || generatingSeriesPoster || uploadingSeriesPoster}
					class="inline-flex items-center justify-center rounded-full bg-[#e50914] px-8 py-3 text-sm font-medium text-white transition hover:bg-[#ff1a27] focus-visible:ring-2 focus-visible:ring-[#e50914] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
				>
					Create Series & Sync Episodes
				</button>
			</div>
		</form>
	{/if}

	<!-- Step 2: Form -->
	{#if !detectedPlaylistId}
	<form method="POST" action={`?/save${submissionQuery}`} use:enhance class="mt-6 space-y-5">
		<!-- Title + Slug -->
		<div class="jf-surface-soft rounded-2xl p-5">
			<div class="mb-4 text-sm font-medium text-white/80">Basic Info</div>
			<div class="space-y-4">
				<label class="block space-y-1.5">
					<span class="text-xs text-white/60">Title <span class="text-red-400">*</span></span>
					<input
						type="text"
						name="title"
						required
						bind:value={title}
						oninput={updateSlug}
						placeholder="Film title"
						class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
					/>
				</label>

				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
					<label class="block space-y-1.5">
						<span class="text-xs text-white/60">Year</span>
						<input
							type="text"
							name="year"
							bind:value={year}
							oninput={updateSlug}
							placeholder="e.g. 2024"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
					</label>

					<label class="block space-y-1.5">
						<span class="text-xs text-white/60">Slug</span>
						<input
							type="text"
							name="slug"
							bind:value={slug}
							oninput={() => {
								slugTouched = true;
								updatePosterUrlFromSlug();
							}}
							placeholder="auto-generated from title"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 font-mono text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
					</label>
				</div>

				<label class="block space-y-1.5">
					<span class="text-xs text-white/60">Description</span>
					<textarea
						name="description"
						rows="4"
						bind:value={description}
						placeholder="Film description"
						class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
					></textarea>
				</label>
			</div>
		</div>

		<!-- Video / Provider -->
		<div class="jf-surface-soft rounded-2xl p-5">
			<div class="mb-4 text-sm font-medium text-white/80">Video Source</div>
			<div class="space-y-4">
				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
					<label class="block space-y-1.5">
						<span class="text-xs text-white/60">Video ID</span>
						<input
							type="text"
							name="video_id"
							bind:value={videoId}
							placeholder="YouTube video ID"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 font-mono text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
					</label>

					<label class="block space-y-1.5">
						<span class="text-xs text-white/60">Vimeo ID</span>
						<input
							type="text"
							name="vimeo_id"
							bind:value={vimeoId}
							placeholder="Vimeo video ID"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 font-mono text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
					</label>

					<label class="block space-y-1.5 sm:col-span-2">
						<span class="text-xs text-white/60">Stream URL (HLS/Bunny/direct)</span>
						<input
							type="url"
							name="stream_url"
							bind:value={streamUrl}
							oninput={() => {
								if (!streamUrl.trim()) return;
								provider = detectStreamProvider(streamUrl);
								externalUrl = streamUrl.trim();
								videoId = '';
								vimeoId = '';
							}}
							placeholder="https://iframe.mediadelivery.net/.../playlist.m3u8"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 font-mono text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
					</label>

					<label class="block space-y-1.5 sm:col-span-2">
						<span class="text-xs text-white/60">Duration</span>
						<input
							type="text"
							name="duration"
							bind:value={duration}
							placeholder="e.g. 1h 23m or 83min"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
					</label>
				</div>

				<input type="hidden" name="external_url" value={externalUrl} />
				<input type="hidden" name="provider" value={provider} />

				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
					<label class="block space-y-1.5">
						<span class="text-xs text-white/60">Trakt</span>
						<input
							type="text"
							name="trakt"
							bind:value={trakt}
							placeholder="Trakt ID"
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>
					</label>
				</div>
			</div>
		</div>

		<!-- Poster -->
		<div class="jf-surface-soft rounded-2xl p-5">
			<div class="mb-4 text-sm font-medium text-white/80">Poster</div>

			<div class="space-y-3">
				<label class="block space-y-1.5">
					<span class="text-xs text-white/60">Thumbnail Preview</span>
					{#if youtubeThumbUrl && !youtubeThumbFailed}
						<img
							src={youtubeThumbUrl}
							alt="YouTube thumbnail preview"
							class="mb-3 aspect-video w-full max-w-md rounded-lg border border-white/10 object-cover"
							onload={handleYouTubeThumbLoad}
							onerror={handleYouTubeThumbError}
						/>
					{:else if youtubeThumbCandidates.length && youtubeThumbFailed}
						<div
							class="mb-3 flex aspect-video w-full max-w-md items-center justify-center rounded-lg border border-white/10 bg-white/5 text-xs text-white/40"
						>
							Preview unavailable
						</div>
					{:else if vimeoThumbUrl && !vimeoThumbFailed}
						<img
							src={vimeoThumbUrl}
							alt="Vimeo thumbnail preview"
							class="mb-3 aspect-video w-full max-w-md rounded-lg border border-white/10 object-cover"
							onerror={() => (vimeoThumbFailed = true)}
						/>
					{:else if vimeoThumbUrl && vimeoThumbFailed}
						<div
							class="mb-3 flex aspect-video w-full max-w-md items-center justify-center rounded-lg border border-white/10 bg-white/5 text-xs text-white/40"
						>
							Preview unavailable
						</div>
					{:else if thumbnailUrl}
						<img
							src={thumbnailUrl}
							alt="Manual thumbnail preview"
							class="mb-3 aspect-video w-full max-w-md rounded-lg border border-white/10 object-cover"
							onerror={() => {
								posterGenerationError = 'Thumbnail preview failed to load. Check the URL.';
							}}
						/>
					{/if}
					<input type="hidden" name="thumbnail" value={posterUrl} />
					<p class="text-xs text-white/50">Poster path will be generated from the filename below.</p>
				</label>

				<label class="block space-y-1.5">
					<span class="text-xs text-white/60">Thumbnail URL (optional)</span>
					<input
						type="url"
						bind:value={thumbnailUrl}
						placeholder="https://.../thumbnail.jpg"
						class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
					/>
					<p class="text-xs text-white/50">Used as the source for poster generation when no video ID is set.</p>
				</label>

				<label class="block space-y-1.5">
					<span class="text-xs text-white/60">Filename</span>
					<input
						type="text"
						bind:value={posterFilename}
						oninput={() => {
							posterTouched = true;
							updatePosterUrlFromFilename();
							generatedPosterPreviewUrl = '';
							generatedPosterSourceLabel = '';
						}}
						onblur={() => {
							if (posterFilename && !/\.webp$/i.test(posterFilename.trim())) {
								posterFilename = `${posterFilename.trim()}.webp`;
								updatePosterUrlFromFilename();
							}
						}}
						placeholder="e.g. my-movie-2024.webp"
						class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 font-mono text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
					/>
					<p class="text-xs text-white/50">Filename for generated poster (no path needed)</p>
				</label>

				<label class="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
					<button
						type="button"
						role="checkbox"
						aria-checked={includeTitleInPosterPrompt}
						aria-label="Include movie title in poster generation"
						onclick={() => (includeTitleInPosterPrompt = !includeTitleInPosterPrompt)}
						class={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none ${includeTitleInPosterPrompt ? 'bg-[#e50914]' : 'bg-white/20'}`}
					>
						<span
							class={`pointer-events-none block h-4 w-4 rounded-full bg-white shadow-lg ring-0 transition-transform ${includeTitleInPosterPrompt ? 'translate-x-4' : 'translate-x-0'}`}
						></span>
					</button>
					<div class="space-y-0.5">
						<span class="block text-sm text-white/80">Add movie title to generated poster</span>
						<p class="text-xs text-white/50">
							Off by default. When enabled, the poster prompt will ask for the title to be included.
						</p>
					</div>
				</label>

				<div class="flex flex-wrap items-center gap-2">
					<button
						type="button"
						onclick={() => generatePosterFromThumbnail()}
						disabled={generatingPoster || uploadingPoster || (!isYouTubeVideoId(videoId) && !vimeoId.trim() && !isUsableImageSource(thumbnailUrl)) || (!slug.trim() && !posterFilename.trim())}
						class="inline-flex items-center justify-center rounded-xl bg-[#e50914] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#ff1a27] disabled:cursor-not-allowed disabled:opacity-40"
					>
						{generatingPoster ? 'Generating Poster…' : 'Generate Poster From Thumbnail'}
					</button>
					<label class="cursor-pointer rounded-xl border border-white/20 px-4 py-2 text-xs font-medium text-white focus-within:ring-2 focus-within:ring-white/60 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-40">
						{uploadingPoster ? 'Uploading Poster…' : 'Upload Poster'}
						<input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" disabled={generatingPoster || uploadingPoster || !slug} onchange={(event) => uploadPosterFile(event, false)} />
					</label>
					{#if generatedPosterSourceLabel}
						<span class="text-xs text-white/55">{generatedPosterSourceLabel}</span>
					{/if}
				</div>
				{#if posterGenerationError}
					<p class="text-xs text-yellow-300">{posterGenerationError}</p>
				{/if}
				{#if generatedPosterPreviewUrl}
					<div class="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
						<p class="text-xs text-white/60">Poster preview</p>
						<img
							src={generatedPosterPreviewUrl}
							alt="Poster preview"
							class="aspect-[2/3] w-full max-w-xs rounded-lg border border-white/10 object-cover"
						/>
					</div>
				{/if}

				<div class="flex items-center gap-2">
					<input
						type="text"
						name="blurhash"
						bind:value={blurhash}
						placeholder="Blurhash string (optional)"
						class="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 font-mono text-xs text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
					/>
					<button
						type="button"
						onclick={generateBlurhash}
						disabled={generatingBlurhash || !posterUrl}
						class="inline-flex items-center justify-center rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-xs font-medium text-white/80 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
					>
						{generatingBlurhash ? 'Generating…' : 'Generate Blurhash'}
					</button>
				</div>
				{#if blurhashError}
					<p class="text-xs text-yellow-300">{blurhashError}</p>
				{/if}
			</div>
		</div>

		<!-- Cast & Crew -->
		<div class="jf-surface-soft rounded-2xl p-5">
			<div class="mb-4 text-sm font-medium text-white/80">Cast & Crew</div>
			<div class="space-y-4">
				<label class="block space-y-1.5">
					<span class="text-xs text-white/60">Creators (comma-separated)</span>
					<div class="relative">
						<input
							type="text"
							name="creators"
							bind:value={creators}
							placeholder="e.g. Channel Name, Director"
							onfocus={() => (creatorsSuggestOpen = true)}
							onblur={() => setTimeout(() => (creatorsSuggestOpen = false), 120)}
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>

						{#if creatorsSuggestOpen && (creatorsSuggestLoading || creatorsSuggestions.length > 0)}
							<div
								class="absolute z-20 mt-2 w-full overflow-hidden rounded-xl border border-white/10 bg-black/20 backdrop-blur"
							>
								{#if creatorsSuggestLoading}
									<div class="px-4 py-3 text-xs text-white/60">Searching…</div>
								{:else}
									<div class="max-h-56 overflow-auto">
										{#each creatorsSuggestions as name (name)}
											<button
												type="button"
												onmousedown={(e) => {
													e.preventDefault();
													applyCreatorSuggestion(name);
												}}
												class="block w-full px-4 py-2.5 text-left text-sm text-white/80 hover:bg-white/10"
											>
												{name}
											</button>
										{/each}
									</div>
								{/if}
							</div>
						{/if}
					</div>
					{#if creatorsSuggestError}
						<p class="text-xs text-yellow-300">{creatorsSuggestError}</p>
					{/if}
				</label>

				<label class="block space-y-1.5">
					<span class="text-xs text-white/60">Starring / Athletes (comma-separated)</span>
					<div class="relative">
						<input
							type="text"
							name="starring"
							bind:value={starring}
							placeholder="e.g. Athlete One, Athlete Two"
							onfocus={() => (starringSuggestOpen = true)}
							onblur={() => setTimeout(() => (starringSuggestOpen = false), 120)}
							class="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#e50914] focus:ring-2 focus:ring-[#e50914]/70 focus:outline-none"
						/>

						{#if starringSuggestOpen && (starringSuggestLoading || starringSuggestions.length > 0)}
							<div
								class="absolute z-20 mt-2 w-full overflow-hidden rounded-xl border border-white/10 bg-black/20 backdrop-blur"
							>
								{#if starringSuggestLoading}
									<div class="px-4 py-3 text-xs text-white/60">Searching…</div>
								{:else}
									<div class="max-h-56 overflow-auto">
										{#each starringSuggestions as name (name)}
											<button
												type="button"
												onmousedown={(e) => {
													e.preventDefault();
													applyStarringSuggestion(name);
												}}
												class="block w-full px-4 py-2.5 text-left text-sm text-white/80 hover:bg-white/10"
											>
												{name}
											</button>
										{/each}
									</div>
								{/if}
							</div>
						{/if}
					</div>
					{#if starringSuggestError}
						<p class="text-xs text-yellow-300">{starringSuggestError}</p>
					{/if}
				</label>

				<label class="flex items-center gap-3">
					<input type="hidden" name="paid" value={paid ? 'true' : 'false'} />
					<button
						type="button"
						role="checkbox"
						aria-checked={paid}
						aria-label="Paid content"
						onclick={() => (paid = !paid)}
						class={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none ${paid ? 'bg-[#e50914]' : 'bg-white/20'}`}
					>
						<span
							class={`pointer-events-none block h-4 w-4 rounded-full bg-white shadow-lg ring-0 transition-transform ${paid ? 'translate-x-4' : 'translate-x-0'}`}
						></span>
					</button>
					<span class="text-sm text-white/80">Paid content</span>
				</label>
			</div>
		</div>

		<!-- Save -->
		<div class="flex justify-end pt-2">
			<button
				type="submit"
				disabled={fetchingMeta || generatingPoster || uploadingPoster}
				class="inline-flex items-center justify-center rounded-full bg-[#e50914] px-8 py-3 text-sm font-medium text-white transition hover:bg-[#ff1a27] focus-visible:ring-2 focus-visible:ring-[#e50914] focus-visible:outline-none disabled:opacity-50"
			>
				Save Film
			</button>
		</div>
	</form>
	{/if}
</div>
