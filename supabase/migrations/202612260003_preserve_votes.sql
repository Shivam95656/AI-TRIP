-- Preserve votes for surviving activity IDs within the same atomic revision.
create or replace function public.save_trip(p_id uuid,p_revision integer,p_patch jsonb) returns void language plpgsql security definer set search_path='' as $$
declare t public.trips; it jsonb; d jsonb; a jsonb; di integer:=0; ai integer; saved_votes jsonb;begin
  if not public.can_access_trip(p_id,true) then raise exception 'FORBIDDEN' using errcode='42501';end if;
  select * into t from public.trips where id=p_id for update;
  if t.revision<>p_revision then raise exception 'REVISION_CONFLICT';end if;
  update public.trips set title=coalesce(p_patch->>'title',title),status=coalesce(p_patch->>'status',status),plan=coalesce(p_patch->'plan',plan),start_date=coalesce((p_patch->'plan'->>'startDate')::date,start_date),end_date=coalesce((p_patch->'plan'->>'endDate')::date,end_date),currency=coalesce(p_patch->'plan'->>'currency',currency),budget_minor=coalesce((p_patch->'plan'->>'budgetMinor')::bigint,budget_minor),revision=revision+1 where id=p_id;
  select * into t from public.trips where id=p_id;
  if p_patch ? 'itinerary' then
    it=p_patch->'itinerary';
    if jsonb_array_length(it->'days') not between 1 and 31 then raise exception 'Invalid itinerary';end if;
    update public.trips set overview=it->>'overview',tips=array(select jsonb_array_elements_text(it->'tips')),packing=array(select jsonb_array_elements_text(it->'packing')),sources=it->'sources',budget_breakdown=it->'budget',notices=array(select jsonb_array_elements_text(it->'notices')) where id=p_id;
    select coalesce(jsonb_agg(to_jsonb(v)), '[]'::jsonb) into saved_votes from public.activity_votes v where trip_id=p_id;
    delete from public.trip_days where trip_id=p_id;
    for d in select * from jsonb_array_elements(it->'days') loop
      if (d->>'date')::date<>t.start_date+di then raise exception 'Invalid itinerary dates';end if;
      insert into public.trip_days(id,trip_id,date,title,position) values((d->>'id')::uuid,p_id,(d->>'date')::date,d->>'title',di);di=di+1;ai=0;
      for a in select * from jsonb_array_elements(d->'activities') loop
        insert into public.itinerary_activities(id,trip_id,day_id,title,description,start_time,duration_minutes,category,estimated_cost_minor,location,latitude,longitude,coordinate_source,fixed,notes,alternatives,opening_hours,position) values((a->>'id')::uuid,p_id,(d->>'id')::uuid,a->>'title',a->>'description',(a->>'startTime')::time,(a->>'durationMinutes')::integer,a->>'category',(a->>'estimatedCostMinor')::bigint,a->>'location',(a->'coordinates'->>'lat')::double precision,(a->'coordinates'->>'lng')::double precision,a->>'coordinateSource',(a->>'fixed')::boolean,a->>'notes',array(select jsonb_array_elements_text(a->'alternatives')),a->'openingHours',ai);ai=ai+1;
      end loop;
    end loop;
    if di<>t.end_date-t.start_date+1 then raise exception 'Invalid itinerary dates';end if;
    insert into public.activity_votes(id,trip_id,activity_id,user_id,value)
    select v.id,v.trip_id,v.activity_id,v.user_id,v.value from jsonb_populate_recordset(null::public.activity_votes,saved_votes) v
    where exists(select 1 from public.itinerary_activities a where a.id=v.activity_id and a.trip_id=p_id);
    insert into public.itinerary_versions(trip_id,revision,snapshot,created_by) values(p_id,p_revision+1,it,auth.uid());
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,metadata) values(auth.uid(),'trip.updated','trip',p_id,jsonb_build_object('revision',p_revision+1));
end$$;
