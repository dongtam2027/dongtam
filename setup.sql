-- =====================================================================
--  포닉스 강화하기 · DB 설정
--  사용법: Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를
--          붙여넣고 Run. 여러 번 실행해도 기존 기록은 지워지지 않아요.
-- =====================================================================

-- ---------- 표 ----------------------------------------------------------

-- 행사 설정(한 줄만 존재)
create table if not exists public.settings (
  id                   int primary key default 1 check (id = 1),
  status               text not null default 'ready'
                         check (status in ('ready', 'running', 'ended')),
  show_class_progress  boolean not null default false, -- 새내기 화면에 분반별 달성도 공개
  show_class_score     boolean not null default false, -- 새내기 화면에 자기 분반 점수 공개
  stat_map             jsonb,                          -- 분야 → 능력치 추첨 결과
  updated_at           timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- 동아리 부스와 문제
create table if not exists public.booths (
  id         bigserial primary key,
  code       text not null unique default substr(md5(random()::text || clock_timestamp()::text), 1, 8),
  name       text not null unique,
  field      text not null,
  question   text,
  choices    jsonb,            -- ["보기1","보기2","보기3","보기4"]
  answer     int check (answer between 1 and 4),
  floor      int,
  x          real,             -- 지도 위 위치(0~100, %)
  y          real,
  created_at timestamptz not null default now()
);

-- 새내기 학번 리스트(받은 경우에만 채움)
create table if not exists public.roster (
  sid   text primary key,
  cls   int  not null check (cls between 1 and 15)
);

-- 접속한 새내기
create table if not exists public.students (
  sid        text primary key check (sid ~ '^[0-9]{8,10}$'),
  cls        int  not null check (cls between 1 and 15),
  created_at timestamptz not null default now()
);

-- 방문·제출 기록
create table if not exists public.visits (
  sid         text   not null references public.students (sid) on delete cascade,
  booth_id    bigint not null references public.booths (id) on delete cascade,
  visited_at  timestamptz not null default now(),
  answered    boolean not null default false,
  correct     boolean not null default false,
  answered_at timestamptz,
  primary key (sid, booth_id)
);
create index if not exists visits_booth_idx on public.visits (booth_id);

-- 표는 함수로만 접근: 직접 읽기·쓰기는 막는다(정답 보호)
alter table public.settings enable row level security;
alter table public.booths   enable row level security;
alter table public.roster   enable row level security;
alter table public.students enable row level security;
alter table public.visits   enable row level security;

-- ---------- 내부 도우미 -------------------------------------------------

create or replace function public._require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not_admin' using errcode = '42501';
  end if;
end $$;

-- 분반별 집계: 참여 인원, 전 분야 달성 인원, 스티커 합계, 분야별 스티커
create or replace function public._class_agg()
returns table (cls int, participants int, achievers int, total bigint, fields json)
language sql stable security definer set search_path = public as $$
  with nf as (select count(distinct field) as n from booths),
  s as (
    select v.sid, st.cls, b.field,
           count(*) + count(*) filter (where v.correct) as stk
    from visits v
    join booths b   on b.id = v.booth_id
    join students st on st.sid = v.sid
    group by v.sid, st.cls, b.field
  ),
  ps as (select sid, cls, count(*) as nfield, sum(stk) as tot from s group by sid, cls),
  cf as (select cls, field, sum(stk) as stk from s group by cls, field)
  select c.cls::int,
         (select count(*) from ps where ps.cls = c.cls)::int,
         (select count(*) from ps, nf where ps.cls = c.cls and nf.n > 0 and ps.nfield >= nf.n)::int,
         coalesce((select sum(tot) from ps where ps.cls = c.cls), 0)::bigint,
         coalesce((select json_object_agg(field, stk) from cf where cf.cls = c.cls), '{}'::json)
  from generate_series(1, 15) as c(cls);
$$;

-- ---------- 새내기용 함수 ------------------------------------------------

-- 로그인 전 정보: 행사 상태, 학번 리스트 사용 여부
create or replace function public.public_info() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'status', s.status,
    'roster', exists (select 1 from roster)
  ) from settings s where s.id = 1;
$$;

create or replace function public.student_login(p_sid text, p_class int default null) returns json
language plpgsql security definer set search_path = public as $$
declare v_cls int;
begin
  if p_sid is null or p_sid !~ '^[0-9]{8,10}$' then
    return json_build_object('ok', false, 'error', 'bad_sid');
  end if;

  select cls into v_cls from students where sid = p_sid;
  if found then
    return json_build_object('ok', true, 'sid', p_sid, 'class', v_cls, 'existing', true);
  end if;

  if exists (select 1 from roster) then
    select cls into v_cls from roster where sid = p_sid;
    if not found then
      return json_build_object('ok', false, 'error', 'not_in_roster');
    end if;
  else
    if p_class is null or p_class < 1 or p_class > 15 then
      return json_build_object('ok', false, 'error', 'need_class');
    end if;
    v_cls := p_class;
  end if;

  insert into students (sid, cls) values (p_sid, v_cls) on conflict (sid) do nothing;
  select cls into v_cls from students where sid = p_sid;
  return json_build_object('ok', true, 'sid', p_sid, 'class', v_cls, 'existing', false);
end $$;

-- 새내기 화면에 필요한 모든 정보(정답 제외)
create or replace function public.student_state(p_sid text) returns json
language plpgsql stable security definer set search_path = public as $$
declare v_cls int; v_set settings%rowtype; v_class_info json := '{}'::json;
begin
  select cls into v_cls from students where sid = p_sid;
  if not found then
    return json_build_object('ok', false, 'error', 'no_student');
  end if;
  select * into v_set from settings where id = 1;

  if v_set.show_class_progress or v_set.show_class_score then
    select json_build_object(
      'progress', case when v_set.show_class_progress then (
         select json_agg(json_build_object(
                  'class', a.cls,
                  'rate', case when a.participants > 0 then round(a.achievers::numeric / a.participants, 3) else 0 end)
                order by a.cls)
         from _class_agg() a) end,
      'score', case when v_set.show_class_score then (
         select case when a.participants > 0 then round(a.total * 24.0 / a.participants, 1) else 0 end
         from _class_agg() a where a.cls = v_cls) end
    ) into v_class_info;
  end if;

  return json_build_object(
    'ok', true,
    'sid', p_sid,
    'class', v_cls,
    'status', v_set.status,
    'booths', coalesce((
      select json_agg(json_build_object('id', id, 'name', name, 'field', field,
                                        'floor', floor, 'x', x, 'y', y) order by field, name)
      from booths), '[]'::json),
    'visits', coalesce((
      select json_agg(json_build_object('booth_id', booth_id, 'answered', answered, 'correct', correct))
      from visits where sid = p_sid), '[]'::json),
    'class_info', v_class_info
  );
end $$;

-- QR 스캔: 방문 +1을 기록하고 문제를 돌려준다(정답은 주지 않음)
create or replace function public.scan_booth(p_sid text, p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare v_status text; b booths%rowtype; v_rows int; v_answered boolean;
begin
  if not exists (select 1 from students where sid = p_sid) then
    return json_build_object('ok', false, 'error', 'no_student');
  end if;
  select * into b from booths where code = p_code;
  if not found then
    return json_build_object('ok', false, 'error', 'no_booth');
  end if;
  select status into v_status from settings where id = 1;
  if v_status <> 'running' then
    return json_build_object('ok', false,
      'error', case when v_status = 'ended' then 'ended' else 'not_started' end,
      'name', b.name);
  end if;

  insert into visits (sid, booth_id) values (p_sid, b.id) on conflict do nothing;
  get diagnostics v_rows = row_count;
  select answered into v_answered from visits where sid = p_sid and booth_id = b.id;

  return json_build_object(
    'ok', true,
    'result', case when v_rows > 0 then 'new' when v_answered then 'done' else 'reopen' end,
    'booth_id', b.id, 'name', b.name, 'field', b.field,
    'question', case when v_answered then null else b.question end,
    'choices',  case when v_answered then null else b.choices end
  );
end $$;

-- 답 제출: 한 번만 가능, 서버에서 채점
create or replace function public.submit_answer(p_sid text, p_code text, p_choice int) returns json
language plpgsql security definer set search_path = public as $$
declare v_status text; b booths%rowtype; v_correct boolean;
begin
  select * into b from booths where code = p_code;
  if not found then
    return json_build_object('ok', false, 'error', 'no_booth');
  end if;
  select status into v_status from settings where id = 1;
  if v_status <> 'running' then
    return json_build_object('ok', false, 'error', case when v_status = 'ended' then 'ended' else 'not_started' end);
  end if;

  update visits
     set answered = true, correct = (p_choice = b.answer), answered_at = now()
   where sid = p_sid and booth_id = b.id and not answered
  returning correct into v_correct;

  if not found then
    if exists (select 1 from visits where sid = p_sid and booth_id = b.id) then
      return json_build_object('ok', false, 'error', 'already');
    end if;
    return json_build_object('ok', false, 'error', 'no_visit');
  end if;

  return json_build_object('ok', true, 'correct', v_correct, 'answer', b.answer, 'field', b.field);
end $$;

-- ---------- 운영진용 함수(로그인한 운영진만) ------------------------------

create or replace function public.admin_overview() returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  perform _require_admin();
  with ps as (
    select v.sid, st.cls,
           count(*) + count(*) filter (where v.correct) as tot,
           count(distinct b.field) as nfield
    from visits v join booths b on b.id = v.booth_id join students st on st.sid = v.sid
    group by v.sid, st.cls
  )
  select json_build_object(
    'settings', (select row_to_json(s) from settings s where id = 1),
    'counts', json_build_object(
       'students', (select count(*) from students),
       'participants', (select count(*) from ps),
       'booths', (select count(*) from booths),
       'fields', (select count(distinct field) from booths),
       'roster', (select count(*) from roster),
       'visits', (select count(*) from visits),
       'stickers', coalesce((select sum(tot) from ps), 0)),
    'classes', (select json_agg(row_to_json(a) order by a.cls) from _class_agg() a),
    'booths', coalesce((
       select json_agg(json_build_object('id', b.id, 'name', b.name, 'field', b.field,
                         'visits', (select count(*) from visits v where v.booth_id = b.id),
                         'correct', (select count(*) from visits v where v.booth_id = b.id and v.correct))
                       order by b.field, b.name)
       from booths b), '[]'::json),
    'top', coalesce((
       select json_agg(t) from (
         select sid, cls as "class", tot as total, nfield from ps
         order by tot desc, nfield desc, sid limit 10) t), '[]'::json)
  ) into r;
  return r;
end $$;

create or replace function public.admin_list_booths() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform _require_admin();
  return coalesce((select json_agg(row_to_json(b) order by b.field, b.name) from booths b), '[]'::json);
end $$;

-- 동아리·문제 불러오기: 동아리명 기준으로 추가 또는 수정(QR 코드는 유지)
create or replace function public.admin_import_booths(p_rows json) returns json
language plpgsql security definer set search_path = public as $$
declare r json; n_new int := 0; n_upd int := 0;
begin
  perform _require_admin();
  for r in select * from json_array_elements(p_rows) loop
    if exists (select 1 from booths where name = r->>'name') then
      update booths set field = r->>'field', question = nullif(r->>'question', ''),
                        choices = r->'choices', answer = nullif(r->>'answer', '')::int
       where name = r->>'name';
      n_upd := n_upd + 1;
    else
      insert into booths (name, field, question, choices, answer)
      values (r->>'name', r->>'field', nullif(r->>'question', ''), r->'choices', nullif(r->>'answer', '')::int);
      n_new := n_new + 1;
    end if;
  end loop;
  return json_build_object('ok', true, 'added', n_new, 'updated', n_upd);
end $$;

create or replace function public.admin_delete_booth(p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  delete from booths where id = p_id;
  return json_build_object('ok', true);
end $$;

create or replace function public.admin_set_booth_pos(p_id bigint, p_floor int, p_x real, p_y real) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update booths set floor = p_floor, x = p_x, y = p_y where id = p_id;
  return json_build_object('ok', true);
end $$;

-- 학번 리스트 불러오기
create or replace function public.admin_import_roster(p_rows json, p_replace boolean default true) returns json
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _require_admin();
  if p_replace then delete from roster where true; end if;
  insert into roster (sid, cls)
  select r->>'sid', (r->>'class')::int from json_array_elements(p_rows) r
  on conflict (sid) do update set cls = excluded.cls;
  -- 이미 접속한 새내기의 분반도 리스트에 맞춘다
  update students s set cls = ro.cls from roster ro where ro.sid = s.sid and s.cls <> ro.cls;
  select count(*) into n from roster;
  return json_build_object('ok', true, 'roster', n);
end $$;

create or replace function public.admin_set_status(p_status text) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  if p_status not in ('ready', 'running', 'ended') then raise exception 'bad_status'; end if;
  update settings set status = p_status, updated_at = now() where id = 1;
  return json_build_object('ok', true, 'status', p_status);
end $$;

create or replace function public.admin_update_settings(p json) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update settings set
    show_class_progress = coalesce((p->>'show_class_progress')::boolean, show_class_progress),
    show_class_score    = coalesce((p->>'show_class_score')::boolean, show_class_score),
    stat_map            = case when p::jsonb ? 'stat_map' then (p->'stat_map')::jsonb else stat_map end,
    updated_at = now()
  where id = 1;
  return json_build_object('ok', true);
end $$;

create or replace function public.admin_student(p_sid text) returns json
language plpgsql stable security definer set search_path = public as $$
declare v_cls int;
begin
  perform _require_admin();
  select cls into v_cls from students where sid = p_sid;
  if not found then return json_build_object('ok', false, 'error', 'no_student'); end if;
  return json_build_object('ok', true, 'sid', p_sid, 'class', v_cls,
    'visits', coalesce((select json_agg(json_build_object('booth_id', booth_id, 'answered', answered, 'correct', correct))
                        from visits where sid = p_sid), '[]'::json));
end $$;

-- 기록 수정: none(기록 삭제) / visited(방문, 오답) / correct(정답)
create or replace function public.admin_set_visit(p_sid text, p_booth_id bigint, p_state text) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  if p_state = 'none' then
    delete from visits where sid = p_sid and booth_id = p_booth_id;
  elsif p_state in ('visited', 'correct') then
    insert into visits (sid, booth_id, answered, correct, answered_at)
    values (p_sid, p_booth_id, true, p_state = 'correct', now())
    on conflict (sid, booth_id) do update set answered = true, correct = (p_state = 'correct'), answered_at = now();
  else
    raise exception 'bad_state';
  end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.admin_set_student_class(p_sid text, p_class int) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update students set cls = p_class where sid = p_sid;
  return json_build_object('ok', true);
end $$;

create or replace function public.admin_delete_student(p_sid text) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  delete from students where sid = p_sid;
  return json_build_object('ok', true);
end $$;

-- CSV 내보내기용: 새내기별 분야 스티커
create or replace function public.admin_export_students() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform _require_admin();
  return coalesce((
    select json_agg(t order by t.cls, t.sid) from (
      select st.sid, st.cls,
             coalesce((select json_object_agg(f.field, f.stk) from (
                select b.field, count(*) + count(*) filter (where v.correct) as stk
                from visits v join booths b on b.id = v.booth_id
                where v.sid = st.sid group by b.field) f), '{}'::json) as fields
      from students st) t), '[]'::json);
end $$;

-- 초기화: records(방문 기록·접속 학번 삭제) / roster(학번 리스트 삭제) / all(둘 다)
create or replace function public.admin_reset(p_mode text) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  if p_mode in ('records', 'all') then
    delete from visits where true;
    delete from students where true;
    update settings set status = 'ready', updated_at = now() where id = 1;
  end if;
  if p_mode in ('roster', 'all') then
    delete from roster where true;
  end if;
  return json_build_object('ok', true);
end $$;

-- ---------- 함수 실행 권한 ----------------------------------------------
revoke all on function public._require_admin() from public, anon, authenticated;
revoke all on function public._class_agg()     from public, anon, authenticated;
grant execute on function public.public_info()                    to anon, authenticated;
grant execute on function public.student_login(text, int)         to anon, authenticated;
grant execute on function public.student_state(text)              to anon, authenticated;
grant execute on function public.scan_booth(text, text)           to anon, authenticated;
grant execute on function public.submit_answer(text, text, int)   to anon, authenticated;

-- 운영진 함수(안에서 로그인 여부를 다시 확인함)
grant execute on function public.admin_overview()                          to authenticated;
grant execute on function public.admin_list_booths()                       to authenticated;
grant execute on function public.admin_import_booths(json)                 to authenticated;
grant execute on function public.admin_delete_booth(bigint)                to authenticated;
grant execute on function public.admin_set_booth_pos(bigint, int, real, real) to authenticated;
grant execute on function public.admin_import_roster(json, boolean)        to authenticated;
grant execute on function public.admin_set_status(text)                    to authenticated;
grant execute on function public.admin_update_settings(json)               to authenticated;
grant execute on function public.admin_student(text)                       to authenticated;
grant execute on function public.admin_set_visit(text, bigint, text)       to authenticated;
grant execute on function public.admin_set_student_class(text, int)        to authenticated;
grant execute on function public.admin_delete_student(text)                to authenticated;
grant execute on function public.admin_export_students()                   to authenticated;
grant execute on function public.admin_reset(text)                         to authenticated;

-- 완료! 아래 Success 메시지가 보이면 다음 단계로 넘어가세요.
