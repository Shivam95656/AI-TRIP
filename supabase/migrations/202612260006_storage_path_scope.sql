-- Explicit outer references avoid resolving name to travel_documents.name.
drop policy private_document_read on storage.objects;
create policy private_document_read on storage.objects for select to authenticated using(bucket_id='travel-documents' and exists(select 1 from public.travel_documents d where d.path=storage.objects.name and public.can_access_trip(d.trip_id)));
drop policy private_document_delete on storage.objects;
create policy private_document_delete on storage.objects for delete to authenticated using(bucket_id='travel-documents' and ((storage.foldername(name))[1]=auth.uid()::text or exists(select 1 from public.travel_documents d where d.path=storage.objects.name and public.can_access_trip(d.trip_id,true))));
