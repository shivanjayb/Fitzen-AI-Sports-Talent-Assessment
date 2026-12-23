-- No outbound auth emails. All fixture rows are rolled back.
begin;
do $$
declare
  athlete_id uuid := gen_random_uuid();
  coach_id_test uuid := gen_random_uuid();
  attempt uuid := gen_random_uuid();
  thread uuid;
begin
  insert into auth.users(id) values(athlete_id),(coach_id_test);
  insert into public.profiles(id, display_name, birth_year, role) values(coach_id_test,'Fixture coach',1995,'coach');
  perform set_config('request.jwt.claim.sub',coach_id_test::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',coach_id_test)::text,true);
  set local role authenticated;
  insert into public.coach_offers(coach_id,expertise,rate_inr,billing_unit,listed) values(coach_id_test,'Technique',14,'session',true);
  perform set_config('request.jwt.claim.sub',athlete_id::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',athlete_id)::text,true);
  insert into public.profiles(id,display_name,birth_year,public_boards) values(athlete_id,'Fixture athlete',1998,false);
  if not exists(select 1 from public.coach_offers where coach_id=coach_id_test) then raise exception 'offer not visible'; end if;
  insert into public.sessions(id,user_id,exercise_id,source,started_at,verdict,form_score,data)
   values(attempt,athlete_id,'bodyweight-squat','camera',now(),'genuine',84,'{}') on conflict(id) do nothing;
  insert into public.training_log(id,user_id,title,unit,amount,recorded_at) values(gen_random_uuid(),athlete_id,'Squat','reps',8,now()) on conflict(id) do nothing;
  insert into public.results(id,user_id,exercise_id,metric,value,form_score,source)
   values(attempt,athlete_id,'bodyweight-squat','reps',8,84,'camera') on conflict(id) do nothing;
  thread:=public.ask_coach(coach_id_test,'Fixture request','bodyweight-squat');
  perform set_config('request.jwt.claim.sub',coach_id_test::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',coach_id_test)::text,true);
  if exists(select 1 from public.training_log where user_id=athlete_id) or exists(select 1 from public.sessions where id=attempt) then raise exception 'private records exposed';end if;
  if exists(select 1 from public.connection_sessions(thread)) then raise exception 'reports shared before acceptance';end if;
  if exists(select 1 from public.leaderboard('bodyweight-squat','world') where display_name='Fixture athlete') then raise exception 'private athlete on board';end if;
  if not public.answer_connection(thread,true) then raise exception 'accept failed';end if;
  if not exists(select 1 from public.connection_sessions(thread) where id=attempt) then raise exception 'report unavailable';end if;
  insert into public.messages(connection_id,body) values(thread,'Fixture reply');
  perform set_config('request.jwt.claim.sub',athlete_id::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',athlete_id)::text,true);
  if (select count(*) from public.messages where connection_id=thread)<>2 then raise exception 'reply unavailable'; end if;
  update public.profiles set public_boards=true where id=athlete_id;
  delete from public.connections where id=thread;
  perform set_config('request.jwt.claim.sub',coach_id_test::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',coach_id_test)::text,true);
  if exists(select 1 from public.connection_sessions(thread)) then raise exception 'access not revoked';end if;
  if not exists(select 1 from public.leaderboard('bodyweight-squat','world',null,'value',200) where display_name='Fixture athlete' and value=8) then raise exception 'public score missing';end if;
end $$;
rollback;
