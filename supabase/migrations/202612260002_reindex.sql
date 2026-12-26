create function public.replace_document_chunks(p_document_id uuid,p_chunks jsonb) returns void language plpgsql security definer set search_path='' as $$declare c jsonb;begin
 if not exists(select 1 from public.knowledge_documents where id=p_document_id) then raise exception 'Document not found';end if;
 if jsonb_array_length(p_chunks)>200 then raise exception 'Too many chunks';end if;
 delete from public.knowledge_chunks where document_id=p_document_id;
 for c in select * from jsonb_array_elements(p_chunks) loop insert into public.knowledge_chunks(id,document_id,content,chunk_index,embedding,model) values((c->>'id')::uuid,p_document_id,c->>'content',(c->>'chunk_index')::integer,(c->>'embedding')::public.vector,c->>'model');end loop;
end$$;
revoke all on function public.replace_document_chunks(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.replace_document_chunks(uuid,jsonb) to service_role;
