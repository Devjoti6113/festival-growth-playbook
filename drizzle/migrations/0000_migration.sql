create table public.dataset_sheets (
  sheet text primary key,
  rows jsonb not null,
  source text not null default 'edit',
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.dataset_sheets to anon, authenticated;
grant all on public.dataset_sheets to service_role;
alter table public.dataset_sheets enable row level security;
create policy "shared workspace read sheets" on public.dataset_sheets for select to anon, authenticated using (true);
create policy "shared workspace write sheets" on public.dataset_sheets for insert to anon, authenticated with check (true);
create policy "shared workspace update sheets" on public.dataset_sheets for update to anon, authenticated using (true) with check (true);
create policy "shared workspace delete sheets" on public.dataset_sheets for delete to anon, authenticated using (true);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  campaign_id text,
  owner text,
  due_date date,
  status text not null default 'todo',
  priority text not null default 'medium',
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.tasks to anon, authenticated;
grant all on public.tasks to service_role;
alter table public.tasks enable row level security;
create policy "shared workspace read tasks" on public.tasks for select to anon, authenticated using (true);
create policy "shared workspace write tasks" on public.tasks for insert to anon, authenticated with check (true);
create policy "shared workspace update tasks" on public.tasks for update to anon, authenticated using (true) with check (true);
create policy "shared workspace delete tasks" on public.tasks for delete to anon, authenticated using (true);

create table public.app_settings (
  id int primary key default 1,
  thresholds jsonb not null default '{}'::jsonb,
  plan jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.app_settings to anon, authenticated;
grant all on public.app_settings to service_role;
alter table public.app_settings enable row level security;
create policy "shared workspace read settings" on public.app_settings for select to anon, authenticated using (true);
create policy "shared workspace write settings" on public.app_settings for insert to anon, authenticated with check (id = 1);
create policy "shared workspace update settings" on public.app_settings for update to anon, authenticated using (id = 1) with check (id = 1);

create table public.change_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  action text not null,
  detail text
);
grant select, insert on public.change_log to anon, authenticated;
grant all on public.change_log to service_role;
alter table public.change_log enable row level security;
create policy "shared workspace read log" on public.change_log for select to anon, authenticated using (true);
create policy "shared workspace write log" on public.change_log for insert to anon, authenticated with check (true);

insert into public.app_settings (id) values (1);

insert into public.tasks (title, description, campaign_id, owner, due_date, status, priority, source) values
('Shift 20% of Paid Social budget to Student Referrals', 'Paid Social has the highest cost per attendee in 2025. Move budget in two steps and watch referral cost per attendee weekly.', 'C02', 'Arjun Verma', '2026-02-10', 'todo', 'high', 'manual'),
('Sign 10 Bengaluru college clubs for group passes', 'College Partnerships had the lowest cost per attendee among large campaigns. Target clubs at Christ, PES, RV, BMS and Jain.', 'C04', 'Meera Iyer', '2026-02-20', 'in_progress', 'high', 'manual'),
('Set up 3-step reminder sequence for confirmed registrants', 'Reduce no-shows: reminder 7 days, 1 day and morning of event, each with QR ticket.', null, 'Nisha Rao', '2026-03-25', 'todo', 'medium', 'manual');