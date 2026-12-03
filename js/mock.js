/* 포닉스 강화하기 · 데모 모드 서버 흉내
   config.js에 서버 주소가 없을 때만 쓰여요. 기록은 이 브라우저(localStorage)에만 저장돼요.
   setup.sql의 함수와 같은 결과를 돌려주도록 맞춰 두었어요. */
(function (G) {
  const KEY = 'phonix_demo_db';
  const FIELDS = ['체육', '공연1', '공연2', '학술', '취미전시', '사회종교'];

  const SAMPLE = [
    ['체육', '축구 동아리', '축구에서 한 팀이 경기장에 내보내는 선수는 몇 명일까요?', ['9명', '10명', '11명', '12명'], 3],
    ['체육', '농구 동아리', '농구에서 3점 슛 라인 밖에서 넣은 슛은 몇 점일까요?', ['1점', '2점', '3점', '4점'], 3],
    ['체육', '배드민턴 동아리', '배드민턴 공의 이름은 무엇일까요?', ['셔틀콕', '퍽', '볼링공', '테니스공'], 1],
    ['공연1', '밴드 동아리', '밴드에서 낮은 음으로 리듬을 받쳐 주는 현악기는?', ['바이올린', '베이스 기타', '하프', '우쿨렐레'], 2],
    ['공연1', '댄스 동아리', '여러 명이 같은 동작을 똑같이 맞추는 것을 무엇이라 할까요?', ['칼군무', '솔로', '애드리브', '프리스타일'], 1],
    ['공연1', '합창 동아리', '합창에서 가장 높은 여성 성부는?', ['알토', '테너', '소프라노', '베이스'], 3],
    ['공연2', '연극 동아리', '무대에서 배우가 관객에게 직접 하는 혼잣말은?', ['방백', '대사', '지문', '독창'], 1],
    ['공연2', '뮤지컬 동아리', '뮤지컬 공연이 끝나고 배우들이 다시 나와 인사하는 것은?', ['인터미션', '커튼콜', '오버추어', '리허설'], 2],
    ['공연2', '마술 동아리', '마술사가 관객의 시선을 다른 곳으로 돌리는 기술은?', ['미스디렉션', '포스', '팜', '셔플'], 1],
    ['학술', '로봇 동아리', '로봇의 움직임을 만드는 전기 모터의 한 종류는?', ['서보 모터', '피스톤', '배터리', '센서'], 1],
    ['학술', '코딩 동아리', '반복 작업을 할 때 주로 쓰는 문법은?', ['for 문', '주석', '변수 선언', 'import'], 1],
    ['학술', '천문 동아리', '태양계에서 가장 큰 행성은?', ['지구', '토성', '목성', '화성'], 3],
    ['취미전시', '사진 동아리', '사진이 밝게 찍히도록 빛을 더 받아들이는 설정은?', ['셔터 속도를 느리게', 'ISO를 낮게', '조리개를 조이기', '플래시 끄기'], 1],
    ['취미전시', '만화 동아리', '만화에서 인물의 말을 담는 말풍선 외 효과 글자를 무엇이라 할까요?', ['의성어·의태어', '각주', '목차', '캡션'], 1],
    ['취미전시', '보드게임 동아리', '체스에서 대각선으로만 움직이는 말은?', ['룩', '비숍', '나이트', '폰'], 2],
    ['사회종교', '봉사 동아리', '자원봉사 시간을 인증받을 때 흔히 쓰는 사이트는?', ['1365', '119', '114', '112'], 1],
    ['사회종교', '환경 동아리', '분리배출 시 페트병에서 먼저 떼어 내야 하는 것은?', ['라벨', '바닥', '입구', '아무것도'], 1],
    ['사회종교', '토론 동아리', '토론에서 상대 주장을 반박하는 단계는?', ['입론', '반론', '요약', '사회'], 2],
  ];

  function fresh() {
    const pos = [[1, 18, 30], [1, 50, 30], [1, 82, 30], [2, 20, 40], [2, 50, 40], [2, 80, 40], [3, 25, 35],
      [3, 55, 35], [3, 80, 60], [4, 20, 30], [4, 50, 30], [4, 80, 30], [1, 20, 72], [1, 50, 72], [1, 80, 72],
      [2, 30, 75], [2, 70, 75], [3, 30, 70]];
    const booths = SAMPLE.map((s, i) => ({ id: i + 1, code: 'demo' + String(i + 1).padStart(4, '0'), name: s[1], field: s[0],
      question: s[2], choices: s[3], answer: s[4], floor: pos[i][0], x: pos[i][1], y: pos[i][2] }));
    return { settings: { id: 1, status: 'running', show_class_progress: true, show_class_score: true, stat_map: null },
      booths, roster: {}, students: {}, visits: {}, seq: booths.length };
  }
  function load() {
    try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.booths) return d; } catch (e) {}
    const d = fresh(); save(d); return d;
  }
  function save(d) { localStorage.setItem(KEY, JSON.stringify(d)); }
  const vkey = (sid, bid) => sid + '|' + bid;
  const visitsOf = (d, sid) => Object.values(d.visits).filter(v => v.sid === sid);

  function classAgg(d) {
    const nf = new Set(d.booths.map(b => b.field)).size;
    const byId = Object.fromEntries(d.booths.map(b => [b.id, b]));
    const per = {};
    Object.values(d.visits).forEach(v => {
      const st = d.students[v.sid], b = byId[v.booth_id]; if (!st || !b) return;
      const p = per[v.sid] || (per[v.sid] = { sid: v.sid, cls: st.cls, fields: {}, tot: 0 });
      const s = 1 + (v.correct ? 1 : 0);
      p.fields[b.field] = (p.fields[b.field] || 0) + s; p.tot += s;
    });
    const rows = [];
    for (let c = 1; c <= 15; c++) {
      const ps = Object.values(per).filter(p => p.cls === c);
      const fields = {};
      ps.forEach(p => Object.entries(p.fields).forEach(([f, s]) => { fields[f] = (fields[f] || 0) + s; }));
      rows.push({ cls: c, participants: ps.length,
        achievers: ps.filter(p => nf > 0 && Object.keys(p.fields).length >= nf).length,
        total: ps.reduce((a, p) => a + p.tot, 0), fields });
    }
    return { rows, per };
  }
  const pub = b => ({ id: b.id, name: b.name, field: b.field, floor: b.floor, x: b.x, y: b.y });

  const F = {
    public_info(d) { return { status: d.settings.status, roster: Object.keys(d.roster).length > 0 }; },
    student_login(d, a) {
      const sid = a.p_sid;
      if (!/^[0-9]{8,10}$/.test(sid || '')) return { ok: false, error: 'bad_sid' };
      if (d.students[sid]) return { ok: true, sid, class: d.students[sid].cls, existing: true };
      let cls;
      if (Object.keys(d.roster).length) {
        cls = d.roster[sid]; if (!cls) return { ok: false, error: 'not_in_roster' };
      } else {
        cls = +a.p_class; if (!(cls >= 1 && cls <= 15)) return { ok: false, error: 'need_class' };
      }
      d.students[sid] = { sid, cls }; d._dirty = true;
      return { ok: true, sid, class: cls, existing: false };
    },
    student_state(d, a) {
      const st = d.students[a.p_sid]; if (!st) return { ok: false, error: 'no_student' };
      const s = d.settings; let ci = {};
      if (s.show_class_progress || s.show_class_score) {
        const { rows } = classAgg(d);
        ci = {
          progress: s.show_class_progress ? rows.map(r => ({ class: r.cls, rate: r.participants ? +(r.achievers / r.participants).toFixed(3) : 0 })) : null,
          score: s.show_class_score ? (() => { const r = rows[st.cls - 1]; return r.participants ? +(r.total * 24 / r.participants).toFixed(1) : 0; })() : null,
        };
      }
      return { ok: true, sid: st.sid, class: st.cls, status: s.status, booths: d.booths.map(pub),
        visits: visitsOf(d, st.sid).map(v => ({ booth_id: v.booth_id, answered: v.answered, correct: v.correct })), class_info: ci };
    },
    scan_booth(d, a) {
      if (!d.students[a.p_sid]) return { ok: false, error: 'no_student' };
      const b = d.booths.find(x => x.code === a.p_code); if (!b) return { ok: false, error: 'no_booth' };
      if (d.settings.status !== 'running') return { ok: false, error: d.settings.status === 'ended' ? 'ended' : 'not_started', name: b.name };
      const k = vkey(a.p_sid, b.id); let result;
      if (!d.visits[k]) { d.visits[k] = { sid: a.p_sid, booth_id: b.id, answered: false, correct: false }; d._dirty = true; result = 'new'; }
      else result = d.visits[k].answered ? 'done' : 'reopen';
      const ans = d.visits[k].answered;
      return { ok: true, result, booth_id: b.id, name: b.name, field: b.field,
        question: ans ? null : b.question, choices: ans ? null : b.choices };
    },
    submit_answer(d, a) {
      const b = d.booths.find(x => x.code === a.p_code); if (!b) return { ok: false, error: 'no_booth' };
      if (d.settings.status !== 'running') return { ok: false, error: d.settings.status === 'ended' ? 'ended' : 'not_started' };
      const v = d.visits[vkey(a.p_sid, b.id)];
      if (!v) return { ok: false, error: 'no_visit' };
      if (v.answered) return { ok: false, error: 'already' };
      v.answered = true; v.correct = (+a.p_choice === b.answer); d._dirty = true;
      return { ok: true, correct: v.correct, answer: b.answer, field: b.field };
    },
    admin_overview(d) {
      const { rows, per } = classAgg(d);
      const ps = Object.values(per);
      return {
        settings: d.settings,
        counts: { students: Object.keys(d.students).length, participants: ps.length, booths: d.booths.length,
          fields: new Set(d.booths.map(b => b.field)).size, roster: Object.keys(d.roster).length,
          visits: Object.keys(d.visits).length, stickers: ps.reduce((a, p) => a + p.tot, 0) },
        classes: rows,
        booths: d.booths.map(b => {
          const vs = Object.values(d.visits).filter(v => v.booth_id === b.id);
          return { id: b.id, name: b.name, field: b.field, visits: vs.length, correct: vs.filter(v => v.correct).length };
        }),
        top: ps.sort((x, y) => y.tot - x.tot || Object.keys(y.fields).length - Object.keys(x.fields).length).slice(0, 10)
          .map(p => ({ sid: p.sid, class: p.cls, total: p.tot, nfield: Object.keys(p.fields).length })),
      };
    },
    admin_list_booths(d) { return d.booths; },
    admin_import_booths(d, a) {
      let added = 0, updated = 0;
      (a.p_rows || []).forEach(r => {
        const ex = d.booths.find(b => b.name === r.name);
        const v = { field: r.field, question: r.question || null, choices: r.choices || null, answer: r.answer ? +r.answer : null };
        if (ex) { Object.assign(ex, v); updated++; }
        else { d.seq++; d.booths.push(Object.assign({ id: d.seq, code: Math.random().toString(16).slice(2, 10), name: r.name, floor: null, x: null, y: null }, v)); added++; }
      });
      d._dirty = true; return { ok: true, added, updated };
    },
    admin_delete_booth(d, a) {
      d.booths = d.booths.filter(b => b.id !== a.p_id);
      Object.keys(d.visits).forEach(k => { if (d.visits[k].booth_id === a.p_id) delete d.visits[k]; });
      d._dirty = true; return { ok: true };
    },
    admin_set_booth_pos(d, a) {
      const b = d.booths.find(x => x.id === a.p_id);
      if (b) { b.floor = a.p_floor; b.x = a.p_x; b.y = a.p_y; d._dirty = true; }
      return { ok: true };
    },
    admin_import_roster(d, a) {
      if (a.p_replace !== false) d.roster = {};
      (a.p_rows || []).forEach(r => { d.roster[r.sid] = +r.class; });
      Object.values(d.students).forEach(s => { if (d.roster[s.sid]) s.cls = d.roster[s.sid]; });
      d._dirty = true; return { ok: true, roster: Object.keys(d.roster).length };
    },
    admin_set_status(d, a) { d.settings.status = a.p_status; d._dirty = true; return { ok: true, status: a.p_status }; },
    admin_update_settings(d, a) {
      const p = a.p || {};
      ['show_class_progress', 'show_class_score'].forEach(k => { if (p[k] != null) d.settings[k] = !!p[k]; });
      if ('stat_map' in p) d.settings.stat_map = p.stat_map;
      d._dirty = true; return { ok: true };
    },
    admin_student(d, a) {
      const st = d.students[a.p_sid]; if (!st) return { ok: false, error: 'no_student' };
      return { ok: true, sid: st.sid, class: st.cls, visits: visitsOf(d, st.sid).map(v => ({ booth_id: v.booth_id, answered: v.answered, correct: v.correct })) };
    },
    admin_set_visit(d, a) {
      const k = vkey(a.p_sid, a.p_booth_id);
      if (a.p_state === 'none') delete d.visits[k];
      else d.visits[k] = { sid: a.p_sid, booth_id: a.p_booth_id, answered: true, correct: a.p_state === 'correct' };
      d._dirty = true; return { ok: true };
    },
    admin_set_student_class(d, a) { if (d.students[a.p_sid]) d.students[a.p_sid].cls = +a.p_class; d._dirty = true; return { ok: true }; },
    admin_delete_student(d, a) {
      delete d.students[a.p_sid];
      Object.keys(d.visits).forEach(k => { if (d.visits[k].sid === a.p_sid) delete d.visits[k]; });
      d._dirty = true; return { ok: true };
    },
    admin_export_students(d) {
      const byId = Object.fromEntries(d.booths.map(b => [b.id, b]));
      return Object.values(d.students).map(st => {
        const fields = {};
        visitsOf(d, st.sid).forEach(v => { const b = byId[v.booth_id]; if (b) fields[b.field] = (fields[b.field] || 0) + 1 + (v.correct ? 1 : 0); });
        return { sid: st.sid, cls: st.cls, fields };
      });
    },
    admin_reset(d, a) {
      if (a.p_mode === 'records' || a.p_mode === 'all') { d.visits = {}; d.students = {}; d.settings.status = 'ready'; }
      if (a.p_mode === 'roster' || a.p_mode === 'all') d.roster = {};
      d._dirty = true; return { ok: true };
    },
    // 데모 전용: 가짜 새내기 약 360명의 기록을 만든다
    admin_demo_fill(d) {
      const rand = Math.random;
      for (let c = 1; c <= 15; c++) {
        const n = 21 + Math.floor(rand() * 7), effort = 0.6 + rand() * 0.6;
        for (let i = 0; i < n; i++) {
          const sid = '2027' + String(c).padStart(2, '0') + String(i + 1).padStart(3, '0');
          d.students[sid] = { sid, cls: c };
          d.booths.forEach(b => {
            if (rand() < 0.35 * effort + 0.15) d.visits[vkey(sid, b.id)] = { sid, booth_id: b.id, answered: true, correct: rand() < 0.7 };
          });
          // 대부분은 분야마다 한 곳 이상 방문
          if (rand() < 0.55 + 0.3 * effort) FIELDS.forEach(f => {
            const bs = d.booths.filter(b => b.field === f); if (!bs.length) return;
            if (!bs.some(b => d.visits[vkey(sid, b.id)])) { const b = bs[Math.floor(rand() * bs.length)]; d.visits[vkey(sid, b.id)] = { sid, booth_id: b.id, answered: true, correct: rand() < 0.7 }; }
          });
        }
      }
      d._dirty = true; return { ok: true };
    },
  };

  G.MockDB = {
    rpc(name, args) {
      const fn = F[name]; if (!fn) throw new Error('unknown function ' + name);
      const d = load();
      const out = fn(d, args || {});
      if (d._dirty) { delete d._dirty; save(d); }
      return JSON.parse(JSON.stringify(out));
    },
    reset() { save(fresh()); },
  };
})(window);
