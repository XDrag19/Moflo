-- Moflo · lược đồ Supabase. Chạy một lần trong SQL Editor của project.
-- Mỗi gia đình (household) có mã mời; chỉ thành viên mới đọc/ghi được dữ liệu của gia đình mình.

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- Mọi bản ghi của app (giao dịch, hóa đơn, mục tiêu, danh mục, cấu hình) nằm ở đây.
create table if not exists public.items (
  household_id uuid not null references public.households(id) on delete cascade,
  col text not null check (col in ('tx','bills','goals','cats','cfg')),
  id text not null check (length(id) between 1 and 80),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (household_id, col, id)
);

create or replace function public.is_member(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from household_members where household_id = h and user_id = auth.uid());
$$;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.items enable row level security;

drop policy if exists "members read household" on public.households;
create policy "members read household" on public.households for select to authenticated using (public.is_member(id));

drop policy if exists "members read membership" on public.household_members;
create policy "members read membership" on public.household_members for select to authenticated using (public.is_member(household_id));

drop policy if exists "members manage items" on public.items;
create policy "members manage items" on public.items for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

-- Quyền dùng bảng qua Data API cho người đã đăng nhập (RLS ở trên vẫn giới hạn từng dòng).
-- Cần khi tắt "Grant API access to new tables automatically" lúc tạo project.
grant usage on schema public to authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, insert, update, delete on public.items to authenticated;
revoke all on public.households, public.household_members, public.items from anon;

-- Tạo gia đình mới và thêm người gọi làm thành viên.
create or replace function public.create_household() returns public.households
language plpgsql security definer set search_path = public as $$
declare h households;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into households default values returning * into h;
  insert into household_members (household_id, user_id) values (h.id, auth.uid());
  return h;
end $$;

-- Tham gia gia đình bằng mã mời (tối đa 2 người).
create or replace function public.join_household(p_code text) returns public.households
language plpgsql security definer set search_path = public as $$
declare h households; n int;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into h from households where code = upper(trim(p_code));
  if not found then raise exception 'household not found'; end if;
  select count(*) into n from household_members where household_id = h.id and user_id <> auth.uid();
  if n >= 2 then raise exception 'household is full'; end if;
  insert into household_members (household_id, user_id) values (h.id, auth.uid()) on conflict do nothing;
  return h;
end $$;

revoke all on function public.create_household() from public, anon;
revoke all on function public.join_household(text) from public, anon;
grant execute on function public.create_household() to authenticated;
grant execute on function public.join_household(text) to authenticated;

-- Đồng bộ thời gian thực.
do $$ begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null; end $$;
