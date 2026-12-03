/* 포닉스 강화하기 · 공통 계산과 도우미 */
(function (G) {
  const CFG = G.PHONIX_CONFIG || {};

  const FIELDS = ['체육', '공연1', '공연2', '학술', '취미전시', '사회종교'];
  const STATS = [
    { key: 'atk',  label: '공격력',     desc: '한 번에 주는 피해' },
    { key: 'spd',  label: '공격속도',   desc: '초당 공격 횟수' },
    { key: 'crit', label: '치명타 확률', desc: '치명타가 터질 확률' },
    { key: 'cdmg', label: '치명타 피해', desc: '치명타의 피해 배율' },
    { key: 'hp',   label: '체력',       desc: '버틸 수 있는 피해량' },
    { key: 'def',  label: '방어력',     desc: '받는 피해 감소' },
  ];
  const STAT_LABEL = Object.fromEntries(STATS.map(s => [s.key, s.label]));
  const CLASS_COUNT = 15;
  const CLASS_COLORS = ['#E8703A', '#D9483B', '#E9A23B', '#7FA650', '#3E9C8C', '#4C8CC9', '#6A6FC4',
    '#A361B5', '#D0679A', '#B5824C', '#5DA2A8', '#C98C2E', '#8C6E5A', '#4F7A54', '#C0574F'];

  // ---- 난수(시드 고정 가능) ----
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rand) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // ---- 분야 → 능력치 무작위 배정 ----
  function drawStatMap(rand) {
    rand = rand || Math.random;
    const keys = shuffle(STATS.map(s => s.key), rand);
    const map = {};
    FIELDS.forEach((f, i) => { map[f] = keys[i]; });
    return map;
  }
  function fieldOfStat(statMap, key) {
    return Object.keys(statMap || {}).find(f => statMap[f] === key);
  }

  // ---- 분반 능력치 계산 ----
  // row: { cls, participants, achievers, total, fields: {분야: 스티커} }
  function classStats(row, statMap) {
    const base = CFG.BASE_CLASS_SIZE || 24;
    const bonusMax = CFG.ALL_FIELD_BONUS == null ? 0.6 : CFG.ALL_FIELD_BONUS;
    const p = row.participants || 0;
    const norm = {};
    FIELDS.forEach(f => { norm[f] = p ? ((row.fields && row.fields[f]) || 0) * base / p : 0; });
    const r = p ? row.achievers / p : 0;
    const b = 1 + bonusMax * r;
    const out = { cls: row.cls, participants: p, achievers: row.achievers || 0, rate: r, bonus: b, norm,
      total: row.total || 0, score: p ? (row.total || 0) * base / p : 0, ready: !!statMap };
    if (!statMap) return out;
    const x = k => norm[fieldOfStat(statMap, k)] || 0;
    out.atkBase = 14 + x('atk') * 0.8;
    out.atk = out.atkBase * b;
    out.spd = Math.min(2.2, 0.7 + x('spd') * 0.016);
    out.crit = Math.min(0.6, 0.05 + x('crit') * 0.008);
    out.cdmg = 1.5 + x('cdmg') * 0.025;
    out.hp = 340 + x('hp') * 11;
    out.def = x('def') * 2.2;
    out.dr = out.def / (out.def + 100);
    out.power = out.atk * out.spd * (1 + out.crit * (out.cdmg - 1)) * out.hp / (1 - out.dr) / 100;
    return out;
  }

  // ---- 개인 ----
  function levelOf(total) { return Math.min(10, Math.floor(total / 4) + 1); }
  function personalStats(booths, visits) {
    const byId = Object.fromEntries(booths.map(b => [b.id, b]));
    const fields = Object.fromEntries(FIELDS.map(f => [f, 0]));
    const visitedFields = new Set();
    let total = 0;
    visits.forEach(v => {
      const b = byId[v.booth_id]; if (!b) return;
      const s = 1 + (v.correct ? 1 : 0);
      fields[b.field] = (fields[b.field] || 0) + s; total += s; visitedFields.add(b.field);
    });
    const allFields = [...new Set(booths.map(b => b.field))];
    const done = allFields.length > 0 && allFields.every(f => visitedFields.has(f));
    return { fields, total, level: levelOf(total), visitedFields, allFields, allDone: done };
  }

  // ---- CSV ----
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c !== ''));
  }
  function toCSV(rows) {
    return '﻿' + rows.map(r => r.map(v => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')).join('\r\n');
  }
  function downloadText(name, text, type) {
    const blob = new Blob([text], { type: type || 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---- 화면 도우미 ----
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function toast(msg, kind) {
    let box = document.getElementById('toast-box');
    if (!box) { box = document.createElement('div'); box.id = 'toast-box'; document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || ''); t.textContent = msg; box.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3100);
  }
  function maskSid(sid) { return sid ? sid.slice(0, -3) + '***' : ''; }
  function pct(v, d) { return (v * 100).toFixed(d == null ? 0 : d) + '%'; }

  // 포닉스 이미지: assets/phoenix1.png~phoenix15.png(분반별)가 있으면 그걸,
  // 없으면 assets/phoenix.png(공통)를, 그것도 없으면 분반 배지로 대신한다
  const phxImgs = {};
  let phxLoading = null;
  function loadImg(src) {
    return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  }
  function loadPhoenix() {
    if (phxLoading) return phxLoading;
    if (typeof Image === 'undefined') return (phxLoading = Promise.resolve());
    phxLoading = Promise.all([
      loadImg('assets/phoenix.png').then(im => { phxImgs.all = im; }),
      ...Array.from({ length: CLASS_COUNT }, (_, i) => loadImg(`assets/phoenix${i + 1}.png`).then(im => { phxImgs[i + 1] = im; })),
    ]);
    return phxLoading;
  }
  function phoenixFor(cls) { return (cls && phxImgs[cls]) || phxImgs.all || null; }

  G.PX = { CFG, FIELDS, STATS, STAT_LABEL, CLASS_COUNT, CLASS_COLORS, rng, shuffle, drawStatMap, fieldOfStat,
    classStats, levelOf, personalStats, parseCSV, toCSV, downloadText, esc, toast, maskSid, pct,
    loadPhoenix, phoenixFor };
})(typeof window !== 'undefined' ? window : globalThis);
