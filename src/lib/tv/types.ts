// Central content type definitions for the TV page

// Facet type definitions
export type FacetType =
	| 'fiction'
	| 'documentary'
	| 'session'
	| 'event'
	| 'tutorial'
	| 'music-video'
	| 'talk';
export type FacetFocus = 'showreel' | 'competition' | 'jam' | 'conceptual' | 'gear' | 'awards';
export type FacetMovement =
	| 'flow'
	| 'big-sends'
	| 'style'
	| 'descents'
	| 'technical'
	| 'speed'
	| 'oldskool'
	| 'contemporary';
export type FacetEnvironment = 'street' | 'rooftops' | 'nature' | 'urbex' | 'gym';
export type FacetProduction = 'raw' | 'casual' | 'produced' | 'premium';
export type FacetPresentation = 'standard' | 'pov' | 'vlog' | 'top-down' | 'stylized';
export type FacetMedium = 'live-action' | 'animation' | 'mixed-media';
export type ContentWarning =
	| 'violence'
	| 'substances'
	| 'strong-language'
	| 'sexual-content'
	| 'intense-themes';
export type FacetEra = '2000s' | '2010s' | '2020s' | '2030s' | 'pre-2000';
export type FacetLength = 'short-form' | 'medium-form' | 'long-form';

export interface Facets {
	type?: FacetType;
	focus?: FacetFocus;
	movement?: FacetMovement[];
	environment?: FacetEnvironment;
	production?: FacetProduction;
	presentation?: FacetPresentation;
	medium?: FacetMedium;
	contentWarnings?: ContentWarning[];
	era?: FacetEra; // Auto-calculated from year
	length?: FacetLength; // Auto-calculated from duration
}

export interface BaseContent {
	id: number | string;
	slug: string;
	title: string;
	availabilityStatus?: 'available' | 'unavailable';
	description?: string;
	thumbnail?: string;
	blurhash?: string;
	type: 'movie' | 'series';
	paid?: boolean;
	provider?: string;
	externalUrl?: string;
	averageRating?: number;
	ratingCount?: number;
	communityRank?: number;
	explicit?: boolean;
	facets?: Facets;
	createdAt?: string;
	updatedAt?: string;
}

export interface Movie extends BaseContent {
	type: 'movie';
	publishedAt?: string; // Verified provider upload date for the current playback source
	year?: string;
	duration?: string; // e.g. "1h 12m" or "40m"
	videoId?: string; // YouTube
	vimeoId?: string; // Vimeo
	streamUrl?: string; // HLS or other direct stream URL
	trakt?: string; // external metadata link
	creators?: string[];
	starring?: string[];
	tracks?: VideoTrack[]; // Optional Spotify-backed tracklist
	musicSearch?: [title: string, artist: string][]; // Compact catalog-only search data
}

export interface Series extends BaseContent {
	type: 'series';
	trakt?: string; // external metadata link
	creators?: string[];
	starring?: string[];
	seasons: Season[]; // Each season must have a playlistId
	episodeCount?: number; // Total episode count across all seasons (dynamically queried)
}

export type ContentItem = Movie | Series;

export interface Song {
	id: number;
	spotifyTrackId?: string;
	spotifyUrl?: string;
	title: string;
	artist: string;
	durationMs?: number;
	explicit?: boolean;
}

export interface VideoTrack {
	startAtSeconds?: number;
	startTimecode?: string;
	source: 'automation' | 'manual';
	importSource?: 'youtube_chapters' | 'youtube_music' | 'mixed';
	song: Song;
}

// Episode/Season model (minimal for now)
export interface Episode {
	id: string; // YouTube video id (or other identifier for external content)
	title: string;
	description?: string;
	publishedAt?: string; // ISO date
	thumbnail?: string; // best-effort thumbnail URL
	position?: number; // episode number within season (1-based)
	duration?: string; // optional, may be unknown without extra API
	externalUrl?: string; // External URL for episodes not on YouTube (paid content)
}

export interface Season {
	id?: number; // Database ID for the season
	seasonNumber: number; // 1-based index
	playlistId?: string; // Optional YouTube playlist backing this season
	customName?: string; // Optional custom display name (e.g., "Competition Year 2023", "Extras")
	episodes?: Episode[]; // optional cache
}

export type SortBy =
	| 'default'
	| 'community-picks'
	| 'added-desc'
	| 'title-asc'
	| 'year-desc'
	| 'year-asc'
	| 'duration-asc'
	| 'duration-desc'
	| 'rating-desc'
	| 'rating-asc';

export type CatalogView = 'grid' | 'list';

// Selected facets for filtering content
export interface SelectedFacets {
	type?: FacetType[];
	focus?: FacetFocus[];
	movement?: FacetMovement[];
	environment?: FacetEnvironment[];
	production?: FacetProduction[];
	presentation?: FacetPresentation[];
	medium?: FacetMedium[];
	era?: FacetEra[];
	length?: FacetLength[];
}

export interface TvState {
	searchQuery: string;
	showPaid: boolean; // show paid content
	sortBy: SortBy;
	showWatched?: boolean;
	watchedBaseIds?: Set<string>;
	inProgressBaseIds?: Set<string>;
	selectedFacets?: SelectedFacets;
	activeFeedSlug?: string | null;
}

export const DEFAULT_TV_STATE: TvState = {
	searchQuery: '',
	showPaid: true,
	sortBy: 'default',
	showWatched: true
};
