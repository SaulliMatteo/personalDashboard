-- Sync del Carrello: i tipi nuovi si scrivono e si rileggono, solo dal proprio utente; quelli sconosciuti restano rifiutati.
begin;
\ir _aiuti.psql
select * from no_plan();

select pg_temp.utente('anna');
select pg_temp.utente('bruno');
select pg_temp.entra('anna');
select public.touch_device('aaaaaaaa-0000-4000-8000-000000000001', 'windows');

select is(public.sync_push('aaaaaaaa-0000-4000-8000-000000000001', $$[
  {"kind": "cart", "uid": "d1111111-1111-4111-8111-111111111111", "changed_at": 1000, "deleted": false,
   "data": {"name": "Regali", "color": "tinta2", "position": 1, "created_at": 1000, "fields": "[]"}},
  {"kind": "cart_item", "uid": "d2222222-2222-4222-8222-222222222222", "changed_at": 1000, "deleted": false,
   "data": {"cart_id": "d1111111-1111-4111-8111-111111111111", "name": "Cuffie", "price_cents": 18900, "currency": "EUR"}},
  {"kind": "cart_photo", "uid": "d3333333-3333-4333-8333-333333333333", "changed_at": 1000, "deleted": false,
   "data": {"item_id": "d2222222-2222-4222-8222-222222222222", "data": "data:image/jpeg;base64,AA", "updated_at": 1000}}
]$$::jsonb), '[]'::jsonb, 'scrive i tre tipi del Carrello');
select is((select count(*)::int from public.sync_records where kind like 'cart%'), 3, 'li rilegge');

select is(public.sync_push('aaaaaaaa-0000-4000-8000-000000000001', $$[
  {"kind": "study_plan", "uid": "plan:x", "changed_at": 1000, "deleted": false, "data": {"slots": "[]"}}
]$$::jsonb), '[]'::jsonb, 'i tipi di prima restano ammessi');

select throws_ok($$select public.sync_push('aaaaaaaa-0000-4000-8000-000000000001',
  '[{"kind": "carrello", "uid": "x", "changed_at": 1000, "deleted": false, "data": {}}]'::jsonb)$$,
  '23514', null, 'un tipo sconosciuto resta rifiutato');
select pg_temp.esci();

select pg_temp.entra('bruno');
select is((select count(*)::int from public.sync_records), 0, 'un altro utente non vede niente');
select pg_temp.esci();

select * from finish();
rollback;
