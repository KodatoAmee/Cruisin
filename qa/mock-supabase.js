// Supabase simulado em memória para testes de interface. Imita a API usada pelo app.
(function () {
  const db = { profiles: [], preferences: [], routes: [], route_forecasts: [], sos_contacts: [], convoys: [], convoy_members: [], messages: [],
    bikes: [], stations: [], entries: [], fuel_entries: [], service_entries: [], service_items: [], expense_entries: [], reminders: [], trips: [], trip_points: [], checklist_templates: [], checklist_runs: [], income_entries: [], fuel_entry_parts: [], bike_members: [],
    classic_routes: [{ slug: 'serra-do-rio-do-rastro', name: 'Serra do Rio do Rastro', sort_order: 1 }, { slug: 'rastro-da-serpente', name: 'Rastro da Serpente', sort_order: 2 }, { slug: 'estrada-da-graciosa', name: 'Estrada da Graciosa', sort_order: 3 }, { slug: 'rio-santos', name: 'Rio-Santos', sort_order: 4 }] };
  window.__db = db;
  let user = null, authCb = null, uid = 0;
  const listeners = [];
  const id = () => 'id-' + (++uid);
  // relações usadas nos selects aninhados: filho -> [coluna no filho, coluna no pai]
  const REL = { income_entries: ['entry_id', 'id'], fuel_entry_parts: ['entry_id', 'entry_id'], fuel_entries: ['entry_id', 'id'], service_entries: ['entry_id', 'id'], expense_entries: ['entry_id', 'id'], service_items: ['entry_id', 'entry_id'] };
  function parts(sel) { const out = []; let depth = 0, cur = ''; for (const c of sel) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += c; } if (cur.trim()) out.push(cur.trim()); return out; }
  function embed(row, sel) {
    const out = { ...row };
    for (const p of parts(sel)) { const m = p.match(/^(\w+)\((.*)\)$/s); if (!m || !REL[m[1]]) continue; const [fk, pk] = REL[m[1]]; out[m[1]] = db[m[1]].filter(c => c[fk] === row[pk]).map(c => embed(c, m[2])); }
    return out;
  }
  function cascade(table, row) {
    const kids = { entries: [['fuel_entries', 'entry_id', 'id'], ['service_entries', 'entry_id', 'id'], ['expense_entries', 'entry_id', 'id'], ['income_entries', 'entry_id', 'id']], fuel_entries: [['fuel_entry_parts', 'entry_id', 'entry_id']], service_entries: [['service_items', 'entry_id', 'entry_id']], bikes: [['entries', 'bike_id', 'id'], ['reminders', 'bike_id', 'id']], trips: [['trip_points', 'trip_id', 'id']] }[table] || [];
    for (const [t, fk, pk] of kids) for (const c of db[t].filter(x => x[fk] === row[pk])) { db[t].splice(db[t].indexOf(c), 1); cascade(t, c); }
  }
  function q(table) {
    let rows = null, op = 'select', payload = null, filters = [], single = false, order = null, lim = null, sel = '*', off = 0;
    const b = {
      select(s) { if (op === 'select' && s) sel = s; return b; }, eq(c, v) { filters.push(r => r[c] === v); return b; }, gt(c, v) { filters.push(r => r[c] > v); return b; }, gte(c, v) { filters.push(r => r[c] >= v); return b; },
      is(c, v) { filters.push(r => (r[c] ?? null) === v); return b; }, range(a, z) { off = a; lim = z - a + 1; return b; },
      in(c, v) { filters.push(r => v.includes(r[c])); return b; }, order(c, o) { order = [c, o?.ascending !== false]; return b; }, limit(n) { lim = n; return b; },
      single() { single = true; return b; }, insert(p) { op = 'insert'; payload = p; return b; }, update(p) { op = 'update'; payload = p; return b; }, delete() { op = 'delete'; return b; },
      then(res, rej) { return run().then(res, rej); }
    };
    async function run() {
      const t = db[table];
      if (op === 'insert') {
        const DEF = { reminders: { active: true, notify_before_km: 300, notify_before_days: 7 }, entries: { validation_flags: [], discount_amount: 0 } }[table] || {};
        const list = (Array.isArray(payload) ? payload : [payload]).map(r => ({ id: id(), created_at: new Date().toISOString(), ...DEF, ...r }));
        if (table === 'convoys') list.forEach(r => { r.invite_code = r.invite_code || 'ABC12345'; r.expires_at = new Date(Date.now() + 864e5).toISOString(); db.convoy_members.push({ convoy_id: r.id, user_id: r.owner_id }); });
        t.push(...list);
        if (table === 'messages') list.forEach(m => listeners.forEach(l => l({ new: m })));
        return { data: single ? list[0] : list, error: null };
      }
      let out = t.filter(r => filters.every(f => f(r)));
      if (op === 'update') { out.forEach(r => Object.assign(r, payload)); return { data: single ? out[0] : out, error: null }; }
      if (op === 'delete') { for (const r of out) { t.splice(t.indexOf(r), 1); cascade(table, r); } return { data: null, error: null }; }
      if (order) out = [...out].sort((a, z) => (a[order[0]] > z[order[0]] ? 1 : -1) * (order[1] ? 1 : -1));
      if (lim) out = out.slice(off, off + lim);
      out = out.map(r => embed(r, sel));
      return { data: single ? out[0] || null : out, error: null };
    }
    return b;
  }
  const client = {
    from: q,
    rpc: async (fn, args) => {
      if (fn === 'join_bike') {
        const bk = db.bikes.find(x => x.invite_code && x.invite_code === String(args.code).trim().toUpperCase());
        if (!bk) return { data: null, error: { message: 'Código inválido ou moto fora da garagem' } };
        if (bk.user_id !== user.id && !db.bike_members.some(m => m.bike_id === bk.id && m.user_id === user.id)) db.bike_members.push({ bike_id: bk.id, user_id: user.id, joined_at: new Date().toISOString() });
        return { data: bk.id, error: null };
      }
      if (fn !== 'join_convoy') return { data: null, error: { message: 'função desconhecida' } };
      const c = db.convoys.find(c => c.invite_code === String(args.code).toUpperCase());
      if (!c) return { data: null, error: { message: 'Código inválido ou comboio expirado' } };
      db.convoy_members.push({ convoy_id: c.id, user_id: user.id }); return { data: c.id, error: null };
    },
    channel: () => ({ on(_e, _f, cb) { listeners.push(cb); return this; }, subscribe() { return this; } }),
    removeChannel() { listeners.length = 0; },
    auth: {
      onAuthStateChange(cb) { authCb = cb; setTimeout(() => cb('INITIAL_SESSION', null)); return { data: { subscription: { unsubscribe() {} } } }; },
      async signInWithPassword({ email, password }) {
        if (password !== 'teste123') return { data: {}, error: { message: 'Invalid login credentials' } };
        user = { id: email === 'piloto@teste.local' ? 'u-1' : 'u-' + email, email };
        if (!db.profiles.some(x => x.id === user.id)) db.profiles.push({ id: user.id, display_name: email === 'piloto@teste.local' ? 'Piloto Teste' : 'Garupa' }); db.preferences.push({ user_id: user.id, units: 'metric' });
        setTimeout(() => authCb('SIGNED_IN', { user })); return { data: { session: { user } }, error: null };
      },
      async signUp({ email }) { if (email === 'existe@teste.local') return { data: {}, error: { message: 'User already registered' } }; return { data: { session: null, user: { email } }, error: null }; },
      async signInWithOAuth() { return { data: {}, error: { message: 'Unsupported provider: provider is not enabled' } }; },
      async signInWithOtp({ phone, options }) { window.__otp = { phone, channel: options?.channel }; return { data: { user: null, session: null }, error: null }; },
      async verifyOtp({ phone, token }) {
        if (token !== '123456') return { data: {}, error: { message: 'Token has expired or is invalid' } };
        user = { id: 'u-2', phone: phone.replace('+', ''), email: '', user_metadata: {} };
        db.profiles.push({ id: user.id, display_name: null }); db.preferences.push({ user_id: user.id, units: 'metric' });
        setTimeout(() => authCb('SIGNED_IN', { user })); return { data: { session: { user } }, error: null };
      },
      async resend({ email }) { window.__resent = email; return { data: {}, error: null }; },
      async signOut() { user = null; setTimeout(() => authCb('SIGNED_OUT', null)); return { error: null }; }
    }
  };
  window.supabase = { createClient: () => client };
})();
