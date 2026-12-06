-- Contract Review: lock down chat history so each visitor only sees their own.
--
-- BEFORE RUNNING: in the Supabase dashboard go to Authentication -> Sign In / Providers
-- and turn ON "Allow anonymous sign-ins". The app (supabase.js) signs each browser in
-- as an anonymous user; that user's id is what ties rows to their owner.
--
-- Run once in the Supabase SQL editor. Rows saved before this migration have no owner
-- and will no longer be visible to anyone through the app (they stay in the table).

-- 1. Who owns each row. Filled in automatically from the signed-in user.
alter table public.chat_messages
  add column if not exists owner_id uuid default auth.uid();

create index if not exists chat_messages_owner_idx
  on public.chat_messages (owner_id, contract_name, created_at desc);

-- 2. Size limits so nobody can stuff the table with huge or malformed rows.
--    NOT VALID = enforced for new rows without failing on any older ones.
alter table public.chat_messages
  add constraint chat_messages_question_len  check (char_length(question) between 1 and 4000) not valid,
  add constraint chat_messages_response_len  check (char_length(response) between 1 and 20000) not valid,
  add constraint chat_messages_reasoning_len check (reasoning is null or char_length(reasoning) <= 10000) not valid,
  add constraint chat_messages_name_len      check (char_length(contract_name) <= 300) not valid,
  add constraint chat_messages_citation_len  check (citation is null or cardinality(citation) <= 50) not valid;

-- 3. Replace the open policies (anyone could read everything) with owner-only ones.
drop policy if exists chat_messages_public_insert on public.chat_messages;
drop policy if exists chat_messages_public_select on public.chat_messages;

create policy chat_messages_owner_insert on public.chat_messages
  for insert to authenticated
  with check (owner_id = auth.uid());

create policy chat_messages_owner_select on public.chat_messages
  for select to authenticated
  using (owner_id = auth.uid());

-- No update or delete policies exist, so history can't be edited or erased from the browser.
revoke update, delete on public.chat_messages from anon, authenticated;

-- 4. Exact per-contract counts for the history list (respects the policies above).
create or replace view public.chat_contracts
  with (security_invoker = true) as
  select contract_name, count(*)::int as count, max(created_at) as last
  from public.chat_messages
  group by contract_name;

grant select on public.chat_contracts to authenticated;

-- Feedback already has rating / length / email checks and an insert-only policy.
-- Nothing to change there; consider adding a CAPTCHA (Authentication -> Attack Protection)
-- if the form gets spammed.
