import { browser } from '$app/env';
import { slugify } from './slug';
import type { ContentItem } from './types';
import { getLatestWatchProgressByBaseId, getSeriesProgressSummary } from './watchHistory';

export function personCreditSummary(name: string, creator: boolean, athlete: boolean) {
	if (creator && athlete) return `All films and series featuring or created by ${name}.`;
	if (creator) return `All films and series created by ${name}.`;
	return `All films and series featuring ${name}.`;
}

export function itemMatchesPersonRole(item: ContentItem, personSlug: string) {
	return {
		creator:
			Array.isArray(item.creators) &&
			item.creators.some((name) => typeof name === 'string' && slugify(name) === personSlug),
		athlete:
			Array.isArray(item.starring) &&
			item.starring.some((name) => typeof name === 'string' && slugify(name) === personSlug)
	};
}

export function computeProfileWatchSummary(
	items: ContentItem[],
	_watchVersion: number
): { percent: number } | null {
	if (!browser) return null;
	if (!items.length) return { percent: 0 };

	let sumPercent = 0;
	for (const item of items) {
		const type = item?.type;
		const id = item?.id;
		if ((type !== 'movie' && type !== 'series') || id === null || id === undefined) {
			continue;
		}
		const baseId = `${type}:${String(id)}`;
		let percent = 0;

		if (type === 'movie') {
			const progress = getLatestWatchProgressByBaseId(baseId);
			if (progress) {
				percent = progress.isWatched
					? 100
					: typeof progress.percent === 'number' && Number.isFinite(progress.percent)
						? progress.percent
						: 0;
			}
		} else {
			const totalEpisodesRaw = Number(item.type === 'series' ? item.episodeCount : undefined);
			const totalEpisodes =
				Number.isFinite(totalEpisodesRaw) && totalEpisodesRaw > 0
					? Math.floor(totalEpisodesRaw)
					: null;
			const summary = getSeriesProgressSummary(baseId, { totalEpisodes });
			if (summary) {
				percent = summary.isWatched
					? 100
					: typeof summary.percent === 'number' && Number.isFinite(summary.percent)
						? summary.percent
						: 0;
			}
		}

		sumPercent += Math.min(100, Math.max(0, percent));
	}

	return { percent: Math.min(100, Math.max(0, Math.round(sumPercent / items.length))) };
}
