/* 포닉스 강화하기 · 서버 통신 (Supabase 또는 데모 모드) */
(function (G) {
  const C = G.PHONIX_CONFIG || {};
  const BASE = (C.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const KEY = (C.SUPABASE_KEY || '').trim();
  const DEMO = !BASE || !KEY;
  const SESSION_KEY = 'phonix_hq_session';

  class NetError extends Error { constructor() { super('network'); this.name = 'NetError'; } }
  class AuthError extends Error { constructor() { super('auth'); this.name = 'AuthError'; } }

  function headers(token) {
    const h = { 'Content-Type': 'application/json', apikey: KEY };
    if (token) h.Authorization = 'Bearer ' + token;
    else if (KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + KEY; // 예전 방식(anon) 키
    return h;
  }

  async function request(url, opt) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      return await fetch(url, Object.assign({ signal: ctrl.signal }, opt));
    } catch (e) {
      throw new NetError();
    } finally { clearTimeout(timer); }
  }

  // ---------- 운영진 로그인 ----------
  const Auth = {
    get() { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; } },
    set(s) { if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); },
    async login(email, password) {
      if (DEMO) { this.set({ demo: true, email }); return true; }
      const res = await request(`${BASE}/auth/v1/token?grant_type=password`, {
        method: 'POST', headers: headers(null), body: JSON.stringify({ email, password }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error_description || data.msg || data.message || '로그인 실패');
      this.set({ access_token: data.access_token, refresh_token: data.refresh_token,
        expires_at: Date.now() + (data.expires_in || 3600) * 1000, email });
      return true;
    },
    async refresh() {
      const s = this.get();
      if (!s || !s.refresh_token) return null;
      const res = await request(`${BASE}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST', headers: headers(null), body: JSON.stringify({ refresh_token: s.refresh_token }) });
      if (!res.ok) { if (res.status >= 400 && res.status < 500) this.set(null); return null; }
      const data = await res.json();
      this.set({ access_token: data.access_token, refresh_token: data.refresh_token,
        expires_at: Date.now() + (data.expires_in || 3600) * 1000, email: s.email });
      return data.access_token;
    },
    async token() {
      const s = this.get();
      if (!s) return null;
      if (s.demo) return 'demo';
      if (s.expires_at - Date.now() < 60000) return await this.refresh();
      return s.access_token;
    },
    loggedIn() { return !!this.get(); },
    logout() { this.set(null); },
  };

  // ---------- 함수 호출 ----------
  async function rpc(name, args, opt) {
    args = args || {}; opt = opt || {};
    if (DEMO) {
      if (opt.admin && !Auth.loggedIn()) throw new AuthError();
      await new Promise(r => setTimeout(r, 60));
      return G.MockDB.rpc(name, args);
    }
    let token = null;
    if (opt.admin) { token = await Auth.token(); if (!token) throw new AuthError(); }
    let res = await request(`${BASE}/rest/v1/rpc/${name}`, { method: 'POST', headers: headers(token), body: JSON.stringify(args) });
    if (res.status === 401 && opt.admin) {
      token = await Auth.refresh();
      if (!token) throw new AuthError();
      res = await request(`${BASE}/rest/v1/rpc/${name}`, { method: 'POST', headers: headers(token), body: JSON.stringify(args) });
    }
    const text = await res.text();
    let data; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!res.ok) {
      const msg = (data && (data.message || data.msg)) || String(text);
      if (/not_admin|JWT|jwt/.test(msg)) throw new AuthError();
      throw new Error(msg);
    }
    return data;
  }

  G.API = { DEMO, rpc, Auth, NetError, AuthError,
    admin: (name, args) => rpc(name, args, { admin: true }) };
})(window);
