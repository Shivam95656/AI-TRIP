alter table public.notifications add column email_sent_at timestamptz;
alter table public.notification_preferences add column itinerary boolean not null default true;
create index pending_notification_email on public.notifications(created_at) where email_sent_at is null;
-- Clients may mark read but cannot forge email delivery status.
revoke update on public.notifications from authenticated;
grant update(read) on public.notifications to authenticated;
