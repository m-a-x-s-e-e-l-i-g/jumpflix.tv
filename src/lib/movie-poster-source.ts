import { BUNNY_POSTER_BASE } from './tv/poster-variants';
import { isYouTubeVideoId } from './youtube-thumbnails';

export function moviePosterSource(videoId?: string | null, thumbnail?: string | null) {
	if (videoId && isYouTubeVideoId(videoId)) return { videoId };
	// Only use artwork from our poster storage. The film's external URL is a web page.
	if (thumbnail?.startsWith(BUNNY_POSTER_BASE)) return { thumbnailUrl: thumbnail };
	return null;
}
