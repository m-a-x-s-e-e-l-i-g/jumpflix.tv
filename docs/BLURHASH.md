# BlurHash placeholders for posters

In Add Movie, choose **Generate Blurhash** after generating or uploading a poster. Saving the film or series stores the hash with the catalog entry. The admin action fetches the poster from its URL, including Bunny CDN URLs, and generates a 4×4 BlurHash.

The legacy mapping in `src/lib/assets/blurhash.ts` covers existing `/images/posters/` paths. Those URLs redirect to Bunny CDN. An entry’s own `blurhash` takes precedence over the legacy mapping.
