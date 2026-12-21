begin;
create table public.spaces(
 id uuid primary key, code text unique not null check(code ~ '^[A-Z0-9]{6}$'),
 admin_hash text not null, title text not null, description text not null,
 expires timestamptz, downloads boolean not null, uploads boolean not null,
 items jsonb not null, version int not null,
 messages jsonb not null default '[]', editing boolean not null default false
);
create index on public.spaces(expires);
create table public.throttles(k text primary key, hits integer not null, until_at timestamptz not null);
alter table public.spaces enable row level security;
alter table public.throttles enable row level security;
revoke all on public.spaces, public.throttles from public, anon, authenticated;
grant all on public.spaces, public.throttles to service_role;
create function public.hit(bucket_key text, seconds int) returns int language sql volatile set search_path='' as $$
insert into public.throttles as t values(bucket_key,1,now()+make_interval(secs=>seconds))
on conflict(k) do update set hits=case when t.until_at<=now() then 1 else t.hits+1 end,
until_at=case when t.until_at<=now() then excluded.until_at else t.until_at end returning hits;
$$;
insert into storage.buckets(id,name,public,file_size_limit) values('notedrop','notedrop',false,4194304);
create function public.sweep() returns table(path text) language plpgsql set search_path='' as $$
begin
 delete from public.throttles where until_at<=now();
 delete from public.spaces where expires<=now();
 return query select o.name from storage.objects o where o.bucket_id='notedrop'
 and o.created_at < now()-interval '1 hour'
 and not exists(select 1 from public.spaces s where s.id::text=split_part(o.name,'/',1)
 and s.items @> jsonb_build_array(jsonb_build_object('blob',split_part(o.name,'/',2)))) limit 500;
end; $$;
revoke execute on function public.hit(text,int), public.sweep() from public,anon,authenticated;
grant execute on function public.hit(text,int), public.sweep() to service_role;

-- Serialize increments for simultaneous readers without overwriting metadata.
create function public.record_download(space_id uuid, expected_code text, blobs text[], is_admin boolean)
returns boolean language plpgsql set search_path='' as $$
begin
 update public.spaces s set version=s.version+1, items=(
   select jsonb_agg(case when elem->>'blob'=any(blobs)
      then jsonb_set(elem,'{count}',to_jsonb((elem->>'count')::bigint+1))
      else elem end order by pos)
   from jsonb_array_elements(s.items) with ordinality as x(elem,pos)
 )
 where s.id=space_id and s.code=expected_code and (s.downloads or is_admin)
 and (s.expires is null or s.expires>now())
 and cardinality(blobs)=(select count(*) from jsonb_array_elements(s.items) as f
   where f->>'blob'=any(blobs));
 return found;
end; $$;
revoke execute on function public.record_download(uuid,text,text[],boolean) from public,anon,authenticated;
grant execute on function public.record_download(uuid,text,text[],boolean) to service_role;
commit;
