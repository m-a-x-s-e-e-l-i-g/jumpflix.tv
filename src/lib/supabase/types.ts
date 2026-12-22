export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type ProfileFavorite = { user_id: string; slot: number; media_id: number | null; episode_id: number | null };
type ProfileList = { id: string; user_id: string; title: string; is_public: boolean; created_at: string };
type ProfileListItem = { list_id: string; media_id: number; added_at: string };
type ProfileClaim = {
	id: string;
	person_slug: string;
	person_name: string;
	user_id: string;
	evidence: string;
	status: 'pending' | 'approved' | 'rejected';
	created_at: string;
};
type VideoSubmission = {
	id: string;
	title: string | null;
	catalog_title: string | null;
	source: string | null;
	source_key: string | null;
	status: 'pending' | 'approved' | 'added' | 'declined';
	created_at: string;
};

type MediaRelationship<Name extends string> = {
	foreignKeyName: Name;
	columns: ['media_id'];
	isOneToOne: false;
	referencedRelation: 'media_items';
	referencedColumns: ['id'];
};

export type Database = {
	public: {
		Tables: {
			video_submissions: {
				Row: VideoSubmission;
				Insert: Pick<VideoSubmission, 'title' | 'source'> & Partial<Pick<VideoSubmission, 'source_key'>>;
				Update: Partial<Pick<VideoSubmission, 'title' | 'status'>>;
				Relationships: [];
			};
			profile_favorites: {
				Row: ProfileFavorite;
				Insert: Pick<ProfileFavorite, 'user_id' | 'slot'> & Partial<Pick<ProfileFavorite, 'media_id' | 'episode_id'>>;
				Update: Partial<ProfileFavorite>;
				Relationships: [
					MediaRelationship<'profile_favorites_media_id_fkey'>,
					{
						foreignKeyName: 'profile_favorites_episode_id_fkey';
						columns: ['episode_id'];
						isOneToOne: false;
						referencedRelation: 'series_episodes';
						referencedColumns: ['id'];
					}
				];
			};
			profile_lists: {
				Row: ProfileList;
				Insert: Pick<ProfileList, 'user_id' | 'title'> & Partial<ProfileList>;
				Update: Partial<ProfileList>;
				Relationships: [];
			};
			profile_list_items: {
				Row: ProfileListItem;
				Insert: Pick<ProfileListItem, 'list_id' | 'media_id'> & Partial<ProfileListItem>;
				Update: Partial<ProfileListItem>;
				Relationships: [
					MediaRelationship<'profile_list_items_media_id_fkey'>,
					{
						foreignKeyName: 'profile_list_items_list_id_fkey';
						columns: ['list_id'];
						isOneToOne: false;
						referencedRelation: 'profile_lists';
						referencedColumns: ['id'];
					}
				];
			};
			profile_claims: {
				Row: ProfileClaim;
				Insert: Pick<ProfileClaim, 'person_slug' | 'person_name' | 'user_id' | 'evidence'> &
					Partial<ProfileClaim>;
				Update: Partial<ProfileClaim>;
				Relationships: [];
			};
			profile_match_reviews: {
				Row: { user_id: string; person_slug: string };
				Insert: { user_id: string; person_slug: string };
				Update: never;
				Relationships: [];
			};
			project_costs: {
				Row: {
					id: number;
					title: string;
					description: string | null;
					vendor: string;
					category: 'hosting' | 'video' | 'ai' | 'developer-tools' | 'database' | 'other';
					amount: number;
					currency: string;
					occurred_at: string;
					coverage: 'direct' | 'sponsored' | 'waived';
					entry_method: 'manual' | 'api_import' | 'seed';
					source_system: string | null;
					source_reference: string | null;
					is_public: boolean;
					metadata: Json;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: number;
					title: string;
					description?: string | null;
					vendor: string;
					category: 'hosting' | 'video' | 'ai' | 'developer-tools' | 'database' | 'other';
					amount: number;
					currency?: string;
					occurred_at?: string;
					coverage?: 'direct' | 'sponsored' | 'waived';
					entry_method?: 'manual' | 'api_import' | 'seed';
					source_system?: string | null;
					source_reference?: string | null;
					is_public?: boolean;
					metadata?: Json;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: number;
					title?: string;
					description?: string | null;
					vendor?: string;
					category?: 'hosting' | 'video' | 'ai' | 'developer-tools' | 'database' | 'other';
					amount?: number;
					currency?: string;
					occurred_at?: string;
					coverage?: 'direct' | 'sponsored' | 'waived';
					entry_method?: 'manual' | 'api_import' | 'seed';
					source_system?: string | null;
					source_reference?: string | null;
					is_public?: boolean;
					metadata?: Json;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [];
			};
			project_donations: {
				Row: {
					id: number;
					supporter_name: string | null;
					note: string | null;
					amount: number;
					currency: string;
					donated_at: string;
					entry_method: 'manual' | 'api_import' | 'seed';
					source_system: string | null;
					source_reference: string | null;
					is_public: boolean;
					metadata: Json;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: number;
					supporter_name?: string | null;
					note?: string | null;
					amount: number;
					currency?: string;
					donated_at?: string;
					entry_method?: 'manual' | 'api_import' | 'seed';
					source_system?: string | null;
					source_reference?: string | null;
					is_public?: boolean;
					metadata?: Json;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: number;
					supporter_name?: string | null;
					note?: string | null;
					amount?: number;
					currency?: string;
					donated_at?: string;
					entry_method?: 'manual' | 'api_import' | 'seed';
					source_system?: string | null;
					source_reference?: string | null;
					is_public?: boolean;
					metadata?: Json;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [];
			};
			spot_chapters: {
				Row: {
					id: number;
					media_id: number;
					media_type: 'movie' | 'series';
					playback_key: string;
					spot_id: string;
					start_seconds: number;
					end_seconds: number;
					created_from_suggestion_id: number | null;
					approved_by: string | null;
					approved_at: string;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: number;
					media_id: number;
					media_type: 'movie' | 'series';
					playback_key?: string;
					spot_id: string;
					start_seconds: number;
					end_seconds: number;
					created_from_suggestion_id?: number | null;
					approved_by?: string | null;
					approved_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: number;
					media_id?: number;
					media_type?: 'movie' | 'series';
					playback_key?: string;
					spot_id?: string;
					start_seconds?: number;
					end_seconds?: number;
					created_from_suggestion_id?: number | null;
					approved_by?: string | null;
					approved_at?: string;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'spot_chapters_media_id_fkey';
						columns: ['media_id'];
						referencedRelation: 'media_items';
						referencedColumns: ['id'];
					}
				];
			};
			person_profiles: {
				Row: {
					slug: string;
					name: string;
					instagram_handles: string[];
					created_at: string;
					updated_at: string;
				};
				Insert: {
					slug: string;
					name: string;
					instagram_handles?: string[];
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					slug?: string;
					name?: string;
					instagram_handles?: string[];
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [];
			};
			user_preferences: {
				Row: {
					user_id: string;
					marketing_opt_in: boolean;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					user_id: string;
					marketing_opt_in?: boolean;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					user_id?: string;
					marketing_opt_in?: boolean;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [];
			};
			watch_history: {
				Row: {
					user_id: string;
					media_id: string;
					media_type: 'movie' | 'series' | 'episode';
					position_seconds: number;
					duration_seconds: number;
					percent_watched: number;
					is_watched: boolean;
					status: 'active' | 'cleared';
					watched_at: string;
					updated_at: string;
					metadata: Json;
				};
				Insert: {
					user_id: string;
					media_id: string;
					media_type: 'movie' | 'series' | 'episode';
					position_seconds?: number;
					duration_seconds?: number;
					percent_watched?: number;
					is_watched?: boolean;
					status?: 'active' | 'cleared';
					watched_at?: string;
					updated_at?: string;
					metadata?: Json;
				};
				Update: {
					user_id?: string;
					media_id?: string;
					media_type?: 'movie' | 'series' | 'episode';
					position_seconds?: number;
					duration_seconds?: number;
					percent_watched?: number;
					is_watched?: boolean;
					status?: 'active' | 'cleared';
					watched_at?: string;
					updated_at?: string;
					metadata?: Json;
				};
				Relationships: [
					{
						foreignKeyName: 'watch_history_user_id_fkey';
						columns: ['user_id'];
						referencedRelation: 'users';
						referencedColumns: ['id'];
					}
				];
			};
			media_items: {
				Row: {
					id: number;
					slug: string;
					type: 'movie' | 'series';
					availability_status: 'available' | 'unavailable';
					title: string;
					description: string | null;
					thumbnail: string | null;
					blurhash: string | null;
					paid: boolean | null;
					provider: string | null;
					external_url: string | null;
					stream_url: string | null;
					year: string | null;
					duration: string | null;
					video_id: string | null;
					vimeo_id: string | null;
					video_metadata: Json | null;
					trakt: string | null;
					creators: string[] | null;
					starring: string[] | null;
					facet_type:
						| 'fiction'
						| 'documentary'
						| 'session'
						| 'event'
						| 'tutorial'
						| 'music-video'
						| 'talk'
						| null;
					facet_focus:
						| 'showreel'
						| 'competition'
						| 'jam'
						| 'conceptual'
						| 'gear'
						| 'awards'
						| null;
					facet_movement: string[] | null;
					facet_environment: 'street' | 'rooftops' | 'nature' | 'urbex' | 'gym' | null;
					facet_production: 'raw' | 'casual' | 'produced' | 'premium' | null;
					facet_presentation: 'standard' | 'pov' | 'vlog' | 'top-down' | 'stylized' | null;
					facet_medium: 'live-action' | 'animation' | 'mixed-media' | null;
					content_warnings: string[] | null;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: number;
					slug: string;
					type: 'movie' | 'series';
					availability_status?: 'available' | 'unavailable';
					title: string;
					description?: string | null;
					thumbnail?: string | null;
					blurhash?: string | null;
					paid?: boolean | null;
					provider?: string | null;
					external_url?: string | null;
					stream_url?: string | null;
					year?: string | null;
					duration?: string | null;
					video_id?: string | null;
					vimeo_id?: string | null;
					video_metadata?: Json | null;
					trakt?: string | null;
					creators?: string[] | null;
					starring?: string[] | null;
					facet_type?:
						| 'fiction'
						| 'documentary'
						| 'session'
						| 'event'
						| 'tutorial'
						| 'music-video'
						| 'talk'
						| null;
					facet_focus?:
						| 'showreel'
						| 'competition'
						| 'jam'
						| 'conceptual'
						| 'gear'
						| 'awards'
						| null;
					facet_movement?: string[] | null;
					facet_environment?: 'street' | 'rooftops' | 'nature' | 'urbex' | 'gym' | null;
					facet_production?: 'raw' | 'casual' | 'produced' | 'premium' | null;
					facet_presentation?: 'standard' | 'pov' | 'vlog' | 'top-down' | 'stylized' | null;
					facet_medium?: 'live-action' | 'animation' | 'mixed-media' | null;
					content_warnings?: string[] | null;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: number;
					slug?: string;
					type?: 'movie' | 'series';
					availability_status?: 'available' | 'unavailable';
					title?: string;
					description?: string | null;
					thumbnail?: string | null;
					blurhash?: string | null;
					paid?: boolean | null;
					provider?: string | null;
					external_url?: string | null;
					stream_url?: string | null;
					year?: string | null;
					duration?: string | null;
					video_id?: string | null;
					vimeo_id?: string | null;
					video_metadata?: Json | null;
					trakt?: string | null;
					creators?: string[] | null;
					starring?: string[] | null;
					facet_type?:
						| 'fiction'
						| 'documentary'
						| 'session'
						| 'event'
						| 'tutorial'
						| 'music-video'
						| 'talk'
						| null;
					facet_focus?:
						| 'showreel'
						| 'competition'
						| 'jam'
						| 'conceptual'
						| 'gear'
						| 'awards'
						| null;
					facet_movement?: string[] | null;
					facet_environment?: 'street' | 'rooftops' | 'nature' | 'urbex' | 'gym' | null;
					facet_production?: 'raw' | 'casual' | 'produced' | 'premium' | null;
					facet_presentation?: 'standard' | 'pov' | 'vlog' | 'top-down' | 'stylized' | null;
					facet_medium?: 'live-action' | 'animation' | 'mixed-media' | null;
					content_warnings?: string[] | null;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [];
			};
			series_seasons: {
				Row: {
					id: number;
					series_id: number;
					season_number: number;
					playlist_id: string | null;
					custom_name: string | null;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: number;
					series_id: number;
					season_number: number;
					playlist_id?: string | null;
					custom_name?: string | null;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: number;
					series_id?: number;
					season_number?: number;
					playlist_id?: string | null;
					custom_name?: string | null;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'series_seasons_series_id_fkey';
						columns: ['series_id'];
						referencedRelation: 'media_items';
						referencedColumns: ['id'];
					}
				];
			};
			series_episodes: {
				Row: {
					id: number;
					season_id: number;
					episode_number: number;
					video_id: string | null;
					title: string | null;
					description: string | null;
					published_at: string | null;
					thumbnail: string | null;
					duration: string | null;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: number;
					season_id: number;
					episode_number: number;
					video_id?: string | null;
					title?: string | null;
					description?: string | null;
					published_at?: string | null;
					thumbnail?: string | null;
					duration?: string | null;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: number;
					season_id?: number;
					episode_number?: number;
					video_id?: string | null;
					title?: string | null;
					description?: string | null;
					published_at?: string | null;
					thumbnail?: string | null;
					duration?: string | null;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'series_episodes_season_id_fkey';
						columns: ['season_id'];
						referencedRelation: 'series_seasons';
						referencedColumns: ['id'];
					}
				];
			};
			songs: {
				Row: {
					id: number;
					spotify_track_id: string | null;
					spotify_url: string | null;
					title: string;
					artist: string;
					duration_ms: number | null;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: number;
					spotify_track_id?: string | null;
					spotify_url?: string | null;
					title: string;
					artist: string;
					duration_ms?: number | null;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: number;
					spotify_track_id?: string | null;
					spotify_url?: string | null;
					title?: string;
					artist?: string;
					duration_ms?: number | null;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [];
			};
			video_songs: {
				Row: {
					id: number;
					video_id: number;
					song_id: number;
					start_offset_seconds: number;
					start_timecode: string | null;
					source: 'automation' | 'manual';
					import_source: 'youtube_chapters' | 'youtube_music' | 'mixed' | null;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: number;
					video_id: number;
					song_id: number;
					start_offset_seconds: number;
					start_timecode?: string | null;
					source?: 'automation' | 'manual';
					import_source?: 'youtube_chapters' | 'youtube_music' | 'mixed' | null;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: number;
					video_id?: number;
					song_id?: number;
					start_offset_seconds?: number;
					start_timecode?: string | null;
					source?: 'automation' | 'manual';
					import_source?: 'youtube_chapters' | 'youtube_music' | 'mixed' | null;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'video_songs_video_id_fkey';
						columns: ['video_id'];
						referencedRelation: 'media_items';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'video_songs_song_id_fkey';
						columns: ['song_id'];
						referencedRelation: 'songs';
						referencedColumns: ['id'];
					}
				];
			};
			ratings: {
				Row: {
					id: number;
					user_id: string;
					media_id: number;
					rating: number;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: number;
					user_id: string;
					media_id: number;
					rating: number;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: number;
					user_id?: string;
					media_id?: number;
					rating?: number;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'ratings_user_id_fkey';
						columns: ['user_id'];
						referencedRelation: 'users';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'ratings_media_id_fkey';
						columns: ['media_id'];
						referencedRelation: 'media_items';
						referencedColumns: ['id'];
					}
				];
			};
		};
		Views: {
			catalog_community_ranks: {
				Row: { media_id: number; community_rank: number };
				Relationships: [];
			};
			media_ratings_summary: {
				Row: {
					media_id: number;
					rating_count: number;
					average_rating: number;
				};
				Relationships: [];
			};
			media_facets_view: {
				Row: {
					id: number;
					slug: string;
					title: string;
					type: 'movie' | 'series';
					facet_type:
						| 'fiction'
						| 'documentary'
						| 'session'
						| 'event'
						| 'tutorial'
						| 'music-video'
						| 'talk'
						| null;
					facet_focus:
						| 'showreel'
						| 'competition'
						| 'jam'
						| 'conceptual'
						| 'gear'
						| 'awards'
						| null;
					facet_movement: string[] | null;
					facet_environment: 'street' | 'rooftops' | 'nature' | 'urbex' | 'gym' | null;
					facet_production: 'raw' | 'casual' | 'produced' | 'premium' | null;
					facet_presentation: 'standard' | 'pov' | 'vlog' | 'top-down' | 'stylized' | null;
					facet_medium: 'live-action' | 'animation' | 'mixed-media' | null;
					content_warnings: string[] | null;
					facet_length: 'short-form' | 'medium-form' | 'long-form' | null;
					facet_era: '2000s' | '2010s' | '2020s' | '2030s' | 'pre-2000' | null;
				};
				Relationships: [];
			};
		};
		Functions: {
			save_playlist_series: {
				Args: { entry: Json; submission_id: string | null; seasons: Json };
				Returns: { id: number; slug: string }[];
			};
			save_catalog_entry: {
				Args: { entry: Json; submission_id: string | null; seasons?: Json };
				Returns: {
					id: number;
					slug: string;
					created_seasons: { id: number; season_number: number }[];
				}[];
			};
			delete_user_account: {
				Args: Record<string, never>;
				Returns: undefined;
			};
			user_stats_overview: {
				Args: { target_user: string };
				Returns: {
					found: boolean;
					username: string | null;
					ratings_count: number;
					reviews_count: number;
					average_rating: number;
					watched_items: number;
					watched_movies: number;
					watched_series: number;
					watched_episodes: number;
					total_position_seconds: number;
					total_duration_seconds: number;
					avg_percent_watched: number;
					catalog_movies: number;
					catalog_episodes: number;
				};
			};
			move_profile_claims: {
				Args: { from_slug: string; to_slug: string; new_name: string };
				Returns: undefined;
			};
			review_profile_match: {
				Args: {
					target_user: string;
					target_slug: string;
					target_name: string;
					match_evidence: string;
					approve: boolean;
				};
				Returns: boolean;
			};
			user_ratings_distribution: {
				Args: { target_user: string };
				Returns: {
					rating: number;
					count: number;
				}[];
			};
			user_rated_media: {
				Args: { target_user: string };
				Returns: {
					media_id: number;
					rating: number;
					updated_at: string;
					type: string;
					title: string;
					slug: string;
				}[];
			};
			user_watched_not_rated: {
				Args: { target_user: string; limit_n?: number };
				Returns: {
					id: number;
					type: string;
					title: string;
					slug: string;
					last_watched: string;
				}[];
			};
			admin_stats_overview: {
				Args: Record<string, never>;
				Returns: {
					total_users: number;
					users_signed_in_last_15m: number;
					users_signed_in_last_24h: number;
					ratings_count: number;
					average_rating: number;
					watch_history_rows: number;
					watch_users: number;
					watched_items: number;
					total_position_seconds: number;
					total_duration_seconds: number;
					avg_percent_watched: number;
				};
			};
			admin_watch_activity: {
				Args: { days?: number };
				Returns: {
					day: string;
					active_users: number;
					updates: number;
					watched_updates: number;
				}[];
			};
			admin_ratings_distribution: {
				Args: Record<string, never>;
				Returns: {
					rating: number;
					count: number;
				}[];
			};
			admin_top_watched_media: {
				Args: { limit_n?: number };
				Returns: {
					media_id: string;
					media_type: string;
					watchers: number;
					avg_percent: number;
				}[];
			};
		};
		Enums: {};
		CompositeTypes: {};
	};
};
