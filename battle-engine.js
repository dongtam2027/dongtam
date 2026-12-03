/* 포닉스 강화하기 · 결투 엔진
   규칙(팀장단 확정)
   - 첫 대진: 무작위로 짝을 짓고, 남는 1개 분반은 무작위 부전승(대기)
   - 한 번의 교전에서 깎을 수 있는 체력은 최대 체력의 40%까지. 넘으면 두 포닉스가 떨어져 새 상대를 찾음
   - 새 상대도 무작위(방금 싸운 상대는 가능하면 피함)
   - 상대를 쓰러뜨리면 잃은 체력의 일부 회복(config.js WINNER_HEAL)
   - 같은 시드면 몇 번을 돌려도 결과가 같다(고정 1/60초 단위로 계산) */
(function (G) {
  const STEP = 1 / 60;
  const CENTER = { x: 500, y: 500 }, RADIUS = 430;
  const SPEED = 230, RANGE = 74, UNIT_R = 34;

  function BattleEngine(teams, opt) {
    opt = opt || {};
    this.rand = G.PX.rng(opt.seed >>> 0);
    this.cap = opt.boutCap == null ? 0.4 : opt.boutCap;
    this.winnerHeal = opt.winnerHeal == null ? 0.5 : opt.winnerHeal;
    this.waitHeal = opt.waitHeal || 0;
    this.tempo = opt.tempo || 1;          // 전체 공격 속도 배율(연출용, 모두에게 같게 적용)
    this.t = 0; this.done = false; this.winner = null; this.events = []; this.order = [];
    const R = this.rand;
    this.units = teams.map(tm => ({
      cls: tm.cls, color: tm.color, atk: tm.atk, spd: tm.spd, crit: tm.crit, cdmg: tm.cdmg, dr: tm.dr,
      max: tm.hp, hp: tm.hp, power: tm.power,
      x: 0, y: 0, vx: 0, vy: 0, opp: null, last: null, lost: 0, timer: 0,
      alive: true, kills: 0, rank: null, lunge: 0, flash: 0, fade: 1, wander: null, meet: null, wasPaired: false,
    }));
    // 첫 대진: 15마리 모두 원 둘레에 무작위 순서로 선다.
    // 무작위로 짝을 지은 7쌍은 경기장 곳곳에 흩어진 결투 지점으로 가서 싸우고,
    // 남은 1마리(무작위 부전승)는 경기장을 돌아다니며 기다린다.
    const order = G.PX.shuffle(this.units, R);
    const n = order.length;
    order.forEach((u, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      u.x = CENTER.x + Math.cos(a) * RADIUS * 0.84; u.y = CENTER.y + Math.sin(a) * RADIUS * 0.84;
    });
    const picks = G.PX.shuffle(this.units, R);
    this.bye = picks[0];
    const rest = picks.slice(1);
    const pairs = [];
    for (let i = 0; i + 1 < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]);
    // 결투 지점: 경기장 안쪽에 서로 떨어진 점들
    const spots = [];
    for (let tries = 0; spots.length < pairs.length && tries < 3000; tries++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * RADIUS * 0.66;
      const p = { x: CENTER.x + Math.cos(a) * r, y: CENTER.y + Math.sin(a) * r };
      const minGap = tries < 2000 ? 175 : 110;
      if (spots.every(q => Math.hypot(q.x - p.x, q.y - p.y) > minGap)) spots.push(p);
    }
    while (spots.length < pairs.length) spots.push({ x: CENTER.x, y: CENTER.y });
    // 각 쌍은 두 포닉스의 가운데에서 가장 가까운 빈 결투 지점으로
    pairs.forEach(([a, b]) => {
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      let best = 0;
      spots.forEach((q, k) => { if (Math.hypot(q.x - mx, q.y - my) < Math.hypot(spots[best].x - mx, spots[best].y - my)) best = k; });
      const spot = spots.splice(best, 1)[0];
      this.pair(a, b);
      a.meet = { x: spot.x - 34, y: spot.y }; b.meet = { x: spot.x + 34, y: spot.y };
    });
    this.units.forEach(u => { u.timer = (0.3 + R() * 0.7) / (u.spd * this.tempo); });
  }

  BattleEngine.prototype.pair = function (a, b) {
    a.opp = b; b.opp = a; a.lost = 0; b.lost = 0; a.wasPaired = true; b.wasPaired = true; a.meet = null; b.meet = null;
    a.timer = (0.3 + this.rand() * 0.7) / (a.spd * this.tempo); b.timer = (0.3 + this.rand() * 0.7) / (b.spd * this.tempo);
    this.events.push({ type: 'pair', a: a.cls, b: b.cls });
  };

  BattleEngine.prototype.alive = function () { return this.units.filter(u => u.alive); };

  BattleEngine.prototype.matchFree = function () {
    const free = G.PX.shuffle(this.units.filter(u => u.alive && !u.opp), this.rand);
    while (free.length >= 2) {
      const a = free.pop();
      let cand = free.filter(u => u !== a.last);
      if (!cand.length) cand = free;
      const b = cand[Math.floor(this.rand() * cand.length)];
      free.splice(free.indexOf(b), 1);
      this.pair(a, b);
    }
  };

  BattleEngine.prototype.step = function () {
    if (this.done) return;
    const R = this.rand, dt = STEP;
    this.t += dt;
    const alive = this.alive();

    for (const u of alive) {
      u.lunge = Math.max(0, u.lunge - dt * 4); u.flash = Math.max(0, u.flash - dt * 5);
      if (u.opp) {
        const o = u.opp, dx = o.x - u.x, dy = o.y - u.y, d = Math.hypot(dx, dy) || 1;
        if (u.meet && d > RANGE * 1.05) {
          // 첫 결투: 정해진 결투 지점으로 이동
          const mx = u.meet.x - u.x, my = u.meet.y - u.y, md = Math.hypot(mx, my);
          if (md > 4) { u.x += mx / md * SPEED * dt; u.y += my / md * SPEED * dt; }
        } else if (d > RANGE) { u.meet = null; u.x += dx / d * SPEED * dt; u.y += dy / d * SPEED * dt; }
        else if (d < RANGE * 0.7) { u.x -= dx / d * SPEED * 0.4 * dt; u.y -= dy / d * SPEED * 0.4 * dt; }
      } else {
        // 대기: 경기장 곳곳을 무작위로 돌아다닌다
        if (!u.wander || Math.hypot(u.wander.x - u.x, u.wander.y - u.y) < 10) {
          const a = R() * Math.PI * 2, r = Math.sqrt(R()) * RADIUS * 0.75;
          u.wander = { x: CENTER.x + Math.cos(a) * r, y: CENTER.y + Math.sin(a) * r };
        }
        const dx = u.wander.x - u.x, dy = u.wander.y - u.y, d = Math.hypot(dx, dy) || 1;
        u.x += dx / d * SPEED * 0.45 * dt; u.y += dy / d * SPEED * 0.45 * dt;
        if (this.waitHeal) u.hp = Math.min(u.max, u.hp + u.max * this.waitHeal * dt);
      }
      // 겹치지 않게 살짝 밀어내기
      for (const v of alive) {
        if (v === u) continue;
        const dx = u.x - v.x, dy = u.y - v.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < UNIT_R * 1.7) { const p = (UNIT_R * 1.7 - d) * 0.5; u.x += dx / d * p * dt * 8; u.y += dy / d * p * dt * 8; }
      }
      const dc = Math.hypot(u.x - CENTER.x, u.y - CENTER.y);
      if (dc > RADIUS - UNIT_R) { u.x = CENTER.x + (u.x - CENTER.x) / dc * (RADIUS - UNIT_R); u.y = CENTER.y + (u.y - CENTER.y) / dc * (RADIUS - UNIT_R); }
    }

    // 공격
    for (const u of alive) {
      if (!u.alive || !u.opp) continue;
      const o = u.opp;
      if (Math.hypot(o.x - u.x, o.y - u.y) > RANGE * 1.05) continue;
      u.timer -= dt;
      if (u.timer > 0) continue;
      u.timer += 1 / (u.spd * this.tempo);
      const crit = R() < u.crit;
      let dmg = u.atk * (crit ? u.cdmg : 1) * (1 - o.dr) * (0.95 + R() * 0.1);
      const room = this.cap * o.max - o.lost;           // 이번 교전에서 더 깎을 수 있는 양
      dmg = Math.max(0, Math.min(dmg, room));
      o.hp -= dmg; o.lost += dmg; o.flash = 1; u.lunge = 1;
      this.events.push({ type: 'hit', from: u.cls, to: o.cls, x: o.x, y: o.y, dmg, crit });
      if (o.hp <= 0.0001) { this.kill(u, o); continue; }
      if (o.lost >= this.cap * o.max - 1e-6) this.breakOff(u, o);
    }

    if (this.alive().length <= 1) { this.finish(); return; }
    this.matchFree();
  };

  BattleEngine.prototype.breakOff = function (a, b) {
    a.opp = null; b.opp = null; a.last = b; b.last = a; a.lost = 0; b.lost = 0; a.wander = null; b.wander = null;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    a.x -= dx / d * 30; a.y -= dy / d * 30; b.x += dx / d * 30; b.y += dy / d * 30;
    this.events.push({ type: 'break', a: a.cls, b: b.cls, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  };

  BattleEngine.prototype.kill = function (killer, dead) {
    dead.alive = false; dead.hp = 0; dead.opp = null;
    dead.rank = this.alive().length + 1;
    this.order.push(dead);
    killer.kills++; killer.opp = null; killer.last = null; killer.lost = 0; killer.wander = null;
    const heal = (killer.max - killer.hp) * this.winnerHeal;
    killer.hp = Math.min(killer.max, killer.hp + heal);
    this.events.push({ type: 'ko', killer: killer.cls, dead: dead.cls, rank: dead.rank, x: dead.x, y: dead.y, heal });
  };

  BattleEngine.prototype.finish = function () {
    const w = this.alive()[0];
    if (w) { w.rank = 1; this.order.push(w); }
    this.winner = w; this.done = true;
    this.events.push({ type: 'win', cls: w && w.cls });
  };

  // 화면 없이 끝까지 돌리기(검증·미리보기용)
  BattleEngine.prototype.runToEnd = function (maxT) {
    maxT = maxT || 900;
    while (!this.done && this.t < maxT) { this.step(); this.events.length = 0; }
    return this;
  };

  BattleEngine.STEP = STEP; BattleEngine.CENTER = CENTER; BattleEngine.RADIUS = RADIUS; BattleEngine.UNIT_R = UNIT_R;
  G.BattleEngine = BattleEngine;
})(typeof window !== 'undefined' ? window : globalThis);
