-- Voice notes in channel chat: an audio clip attached to a channel message
-- (content may be blank).

alter table public.channel_messages add column if not exists audio_url text;
alter table public.channel_messages add column if not exists audio_duration integer;
