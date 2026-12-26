-- Notifications are committed with the collaboration event, never with model output.
create function public.notify_collaboration() returns trigger language plpgsql security definer set search_path='' as $$
declare recipient uuid; trip_title text;begin
 select title into trip_title from public.trips where id=new.trip_id;
 for recipient in select owner_id from public.trips where id=new.trip_id union select user_id from public.trip_collaborators where trip_id=new.trip_id loop
  if recipient=auth.uid() then continue;end if;
  if exists(select 1 from public.notification_preferences where user_id=recipient and collaboration=false) then continue;end if;
  insert into public.notifications(user_id,trip_id,title,body,kind)values(recipient,new.trip_id,'Trip collaboration update',trip_title || ': ' || case when tg_table_name='trip_comments' then 'a new comment was added.' else 'a collaborator joined.' end,'collaboration');
 end loop;return new;end$$;
create trigger comment_notification after insert on public.trip_comments for each row execute function public.notify_collaboration();
create trigger collaborator_notification after insert on public.trip_collaborators for each row execute function public.notify_collaboration();
revoke all on function public.notify_collaboration() from public,anon,authenticated;
