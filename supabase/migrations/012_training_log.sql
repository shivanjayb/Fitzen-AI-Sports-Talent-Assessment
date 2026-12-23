-- Private unscored manual training and water entries. Never read by leaderboard functions.
create table public.training_log (
 id uuid primary key,
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 title text not null check(length(btrim(title)) between 1 and 100),
 unit text not null check(unit in ('ml','sec','reps','attempts')),
 amount numeric not null check(amount>0 and amount<=99999 and (unit<>'ml' or amount<=5000)),
 recorded_at timestamptz not null
);
create index training_log_owner_date on public.training_log(user_id,recorded_at desc);
alter table public.training_log enable row level security;
revoke all on public.training_log from public,anon,authenticated;
grant select,insert,delete on public.training_log to authenticated;
create policy own_training_log on public.training_log for all to authenticated
 using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
