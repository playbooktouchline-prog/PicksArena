-- =====================================================================
-- Photos in the support chat. The files sit in a private storage bucket
-- ('support', made by the server on first use); only the path is kept here.
-- Run this before deploying the app version that reads image_path.
-- =====================================================================

alter table public.support_messages add column image_path text check (length(image_path) <= 100);

-- A message needs words, a photo, or both.
alter table public.support_messages drop constraint support_messages_body_check;
alter table public.support_messages add constraint support_messages_body_check
  check (length(body) <= 2000 and (length(body) >= 1 or image_path is not null));
