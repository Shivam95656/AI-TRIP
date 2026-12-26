-- This entry point is callable only by the trusted background worker role.
-- It re-checks the initiating user's current rights before committing a generated plan.
create function public.save_generated_trip(p_job_id uuid,p_revision integer,p_itinerary jsonb) returns void language plpgsql security definer set search_path='' as $$
declare j public.ai_generation_jobs;begin
 select * into j from public.ai_generation_jobs where id=p_job_id for update;
 if j.id is null or j.status not in ('queued','running','failed') then raise exception 'Generation is no longer active';end if;
 perform set_config('request.jwt.claim.sub',j.user_id::text,true);
 if not public.can_access_trip(j.trip_id,true) then raise exception 'FORBIDDEN' using errcode='42501';end if;
 perform public.save_trip(j.trip_id,p_revision,jsonb_build_object('itinerary',p_itinerary,'status','planned'));
 update public.ai_generation_jobs set status='completed',progress=100,stage='Your itinerary is ready' where id=p_job_id;
end$$;
revoke all on function public.save_generated_trip(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.save_generated_trip(uuid,integer,jsonb) to service_role;
