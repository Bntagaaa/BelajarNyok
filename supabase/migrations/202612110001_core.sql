begin;
create schema if not exists bny;
revoke all on schema bny from public, anon, authenticated;

-- Each collection lives behind the Worker RPC boundary. Relational identity and
-- ownership fields are generated from the versioned records below.
do $$
declare collection text;
begin
  foreach collection in array array[
    'content','questions','quizzes','profiles','progress','attempts','bookmarks',
    'cards','revisions','media','audit','credentials','sessions','oauth','idempotency','rate'
  ] loop
    execute format('create table bny.%I (id text primary key, data jsonb not null check (jsonb_typeof(data) = ''object'' and data->>''id'' = id), updated_at timestamptz not null default now())', collection);
    execute format('alter table bny.%I enable row level security', collection);
    execute format('revoke all privileges on bny.%I from public, anon, authenticated', collection);
  end loop;
end $$;

alter table bny.content add column parent_id text generated always as (data->>'parentId') stored references bny.content(id) deferrable initially deferred;
alter table bny.questions add column chapter_id text generated always as (data->>'chapterId') stored not null references bny.content(id) deferrable initially deferred;
alter table bny.quizzes add column chapter_id text generated always as (data->>'chapterId') stored not null references bny.content(id) deferrable initially deferred;
alter table bny.progress add column lesson_id text generated always as (data->>'lessonId') stored not null references bny.content(id) deferrable initially deferred;
alter table bny.bookmarks add column lesson_id text generated always as (data->>'lessonId') stored not null references bny.content(id) deferrable initially deferred;
alter table bny.cards add column lesson_id text generated always as (data->>'lessonId') stored not null references bny.content(id) deferrable initially deferred;
alter table bny.revisions add column lesson_id text generated always as (data->>'lessonId') stored not null references bny.content(id) deferrable initially deferred;
alter table bny.attempts add column quiz_id text generated always as (data->>'quizId') stored not null references bny.quizzes(id) deferrable initially deferred;
do $$
declare name text;
begin
  foreach name in array array['progress','bookmarks','cards','attempts'] loop
    execute format('alter table bny.%I add column user_id text generated always as (data->>''userId'') stored not null references bny.profiles(id) deferrable initially deferred',name);
    execute format('create index on bny.%I(user_id)',name);
    execute format('create index on bny.%I ((data->>''userId''))',name);
  end loop;
end $$;
create index on bny.content(parent_id);
create index on bny.content ((data->>'kind'),(data->>'parentId'));
create index on bny.content ((data->>'state'));
create index on bny.revisions ((data->>'lessonId'), ((data->>'version')::int) desc);
create unique index on bny.progress(user_id,lesson_id);
create unique index on bny.bookmarks(user_id,lesson_id);
create unique index on bny.cards(user_id,lesson_id,(data->>'blockId'));
create index on bny.oauth ((data->>'family'));
create index on bny.attempts ((data->>'expiresAt')) where data->>'submittedAt' is null;
create index on bny.audit ((data->>'at') desc);

create function bny.assert_collection(name text) returns void language plpgsql immutable
set search_path=pg_catalog as $$
begin
 if name is null or name not in ('content','questions','quizzes','profiles','progress','attempts','bookmarks','cards','revisions','media','audit','credentials','sessions','oauth','idempotency','rate') then
   raise exception 'Unknown collection';
 end if;
end $$;

create function public.bny_get(collection text, record_id text) returns jsonb language plpgsql security definer
set search_path=pg_catalog as $$
declare result jsonb;
begin
 perform bny.assert_collection(collection);
 execute format('select data from bny.%I where id = $1',collection) into result using record_id;
 return result;
end $$;

create function public.bny_list(collection text, filters jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer
set search_path=pg_catalog as $$
declare result jsonb; sort_expr text := 'id asc'; field text := filters->>'sort'; ordering text; condition text;
begin
 perform bny.assert_collection(collection);
 if field is not null and field !~ '^[A-Za-z][A-Za-z0-9]*$' then raise exception 'Invalid field'; end if;
 ordering := case when filters->>'desc'='true' then 'desc' else 'asc' end;
 if field is not null then
   sort_expr := format('data->%L %s nulls last, id asc',field,ordering);
 end if;
 condition := case when filters ? 'ids' then 'id in (select jsonb_array_elements_text($4))' else 'true' end;
 for field in select jsonb_object_keys(coalesce(filters->'eq','{}'::jsonb)) loop
   condition := condition || case when filters->'eq'->field = 'null'::jsonb then format(' and data->>%L is null',field) else format(' and data->>%L = ($1->> %L)',field,field) end;
 end loop;
 if filters ? 'before' then condition := condition || format(' and data->>%L < ($5->>''value'')',filters->'before'->>'field'); end if;
 execute format('select coalesce(jsonb_agg(data),''[]''::jsonb) from (select data from bny.%I where %s order by %s limit $2 offset $3) t',collection,condition,sort_expr)
 into result using coalesce(filters->'eq','{}'::jsonb), greatest(1,least(1000,coalesce((filters->>'limit')::int,100))), greatest(0,coalesce((filters->>'offset')::int,0)), filters->'ids', filters->'before';
 return result;
end $$;

create function public.bny_commit(changes jsonb) returns jsonb language plpgsql security definer
set search_path=pg_catalog as $$
declare change jsonb; previous jsonb; collection text; record_id text;
begin
 if jsonb_typeof(changes) <> 'array' or jsonb_array_length(changes)>501 then raise exception 'Invalid transaction size'; end if;
 for collection,record_id in select distinct value->>'table',value->>'id' from jsonb_array_elements(changes) order by 1,2 loop
   perform bny.assert_collection(collection);
   perform pg_advisory_xact_lock(hashtextextended(collection || '/' || record_id,0));
 end loop;
 for change in select value from jsonb_array_elements(changes) loop
   collection := change->>'table';
   record_id := change->>'id';
   if change->>'guard' = 'true' then
     execute format('select data from bny.%I where id=$1',collection) into previous using record_id;
     if coalesce(previous,'null'::jsonb) is distinct from change->'expected' then
       raise exception using errcode='23505', message='Record changed';
     end if;
   end if;
   if change ? 'data' then
     execute format('insert into bny.%I (id,data) values ($1,$2) on conflict (id) do update set data=excluded.data,updated_at=now()',collection) using record_id,change->'data';
   else
     execute format('delete from bny.%I where id=$1',collection) using record_id;
   end if;
 end loop;
 return '{"ok":true}'::jsonb;
end $$;

create function public.bny_cleanup() returns void language plpgsql security definer
set search_path=pg_catalog as $$
declare collection text;
begin
 foreach collection in array array['rate','oauth','sessions'] loop
   execute format('delete from bny.%I where id in (select id from bny.%I where (data->>''expires'')::bigint < $1 limit 5000)',collection,collection)
     using (extract(epoch from (now() - interval '1 day'))*1000)::bigint;
 end loop;
 delete from bny.idempotency where updated_at < now()-interval '30 days';
end $$;
revoke all on function public.bny_cleanup() from public, anon, authenticated;
grant execute on function public.bny_cleanup() to service_role;

revoke all on all functions in schema bny from public, anon, authenticated;
revoke all on function public.bny_get(text,text), public.bny_list(text,jsonb), public.bny_commit(jsonb) from public, anon, authenticated;
grant execute on function public.bny_get(text,text), public.bny_list(text,jsonb), public.bny_commit(jsonb) to service_role;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('belajarnyok-media','belajarnyok-media',false,5242880,array['image/png','image/jpeg','image/webp','application/pdf','audio/mpeg','video/mp4'])
on conflict (id) do nothing;
commit;
