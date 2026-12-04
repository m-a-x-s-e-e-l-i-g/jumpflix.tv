update public.media_items
set thumbnail = 'https://jumpflix-posters.b-cdn.net' || thumbnail
where thumbnail like '/images/posters/%';
