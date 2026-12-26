create function public.match_destinations(query_embedding vector(768),embedding_model text default 'gemini-embedding-001') returns table(slug text,similarity double precision) language sql stable security invoker set search_path=public as $$select d.slug,1-(e.embedding<=>query_embedding) from public.destination_embeddings e join public.destinations d on d.id=e.destination_id where d.published and e.model=embedding_model order by e.embedding<=>query_embedding limit 100$$;
revoke all on function public.match_destinations(vector,text) from public,anon;
grant execute on function public.match_destinations(vector,text) to authenticated,service_role;
-- Usage is written by trusted server code; clients cannot invent billable metrics.
drop policy usage_insert on public.ai_usage_logs;
alter table public.notifications add column kind text not null default 'itinerary' check(kind in ('departure','activities','collaboration','budget','itinerary'));
-- Protect parent-child links even if clients bypass the REST API.
create function public.check_activity_parent() returns trigger language plpgsql set search_path='' as $$begin if not exists(select 1 from public.trip_days where id=new.day_id and trip_id=new.trip_id) then raise exception 'Activity day must belong to the same trip';end if;return new;end$$;
create trigger activity_parent_check before insert or update on public.itinerary_activities for each row execute function public.check_activity_parent();
-- Immutable ownership is enforced independently of application code.
create function public.immutable_trip_owner() returns trigger language plpgsql set search_path='' as $$begin if new.owner_id<>old.owner_id then raise exception 'Trip ownership cannot be changed';end if;return new;end$$;
create trigger trip_owner_immutable before update on public.trips for each row execute function public.immutable_trip_owner();
create function public.audit_administration() returns trigger language plpgsql security definer set search_path='' as $$begin insert into public.audit_logs(actor_id,action,entity_type,entity_id) values(auth.uid(),lower(tg_op),tg_table_name,case when tg_op='DELETE' then old.id else new.id end);if tg_op='DELETE' then return old;end if;return new;end$$;
do $$declare t text;begin foreach t in array array['destinations','knowledge_documents','content_reports','feature_flags'] loop execute format('create trigger audit_admin_change after insert or update or delete on public.%I for each row execute function public.audit_administration()',t);end loop;end$$;
