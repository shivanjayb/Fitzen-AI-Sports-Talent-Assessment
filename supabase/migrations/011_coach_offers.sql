-- An informational listing, never a payment or permission to see an athlete.
create table public.coach_offers (
  coach_id uuid primary key references public.profiles(id) on delete cascade,
  expertise text not null check (length(btrim(expertise)) between 1 and 160),
  rate_inr integer not null check (rate_inr between 0 and 100000),
  billing_unit text not null check (billing_unit in ('minute','session')),
  athletes_coached integer check (athletes_coached between 0 and 1000000),
  listed boolean not null default false
);
alter table public.coach_offers enable row level security;
revoke all on public.coach_offers from public, anon, authenticated;
grant select,insert,update,delete on public.coach_offers to authenticated;
create policy manage_own_offer on public.coach_offers for all to authenticated
using (coach_id=(select auth.uid()))
with check (coach_id=(select auth.uid()) and exists (
  select 1 from public.profiles p where p.id=(select auth.uid()) and p.role in ('coach','admin') and not public.is_minor(p.birth_year)
));
create policy read_listed_offers on public.coach_offers for select to authenticated
using (listed and coach_id in (select d.id from public.coach_directory() d where not d.temporary));
