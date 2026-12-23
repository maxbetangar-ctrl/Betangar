-- Permite re-subir (upsert) archivos en el bucket privado retenciones-firmadas para roles autorizados.
drop policy if exists retf_storage_upd on storage.objects;
create policy retf_storage_upd on storage.objects
  for update to authenticated
  using (
    bucket_id = 'retenciones-firmadas'
    and app_rol() = any(array['superadmin','revisor','admin','operador','directivo'])
    and not app_solo_lectura()
  )
  with check (
    bucket_id = 'retenciones-firmadas'
    and app_rol() = any(array['superadmin','revisor','admin','operador','directivo'])
    and not app_solo_lectura()
  );
