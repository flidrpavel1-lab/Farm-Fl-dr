// Přihlášení a synchronizace se Supabase. Publishable klíč smí být veřejný, data chrání RLS.
const Store = (() => {
  const SB_URL = 'https://lngxlvfbeybqwuqhjorg.supabase.co';
  const SB_KEY = 'sb_publishable_VHaSmJIumHYmyLSlWianlw_TRxvqDXx';
  let sb, uid, app, base = null, ver = 0, dirty = false, ready = false, queue = Promise.resolve();
  const $ = id => document.getElementById(id);
  const copy = x => x === undefined ? x : JSON.parse(JSON.stringify(x));
  const key = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);
  const same = (a, b) => key(a) === key(b);
  const status = t => { $('sync').textContent = t; };
  const cacheKey = () => 'flidr-sb-' + uid;
  const cache = () => { try { localStorage.setItem(cacheKey(), JSON.stringify({ data: app.get(), base, ver, dirty })); } catch (e) { status('Paměť zařízení je plná'); } };
  const pull = () => sb.from('farm_state').select('data,version').eq('user_id', uid).maybeSingle();

  // Sloučení: b = naposledy synchronizováno, l = tohle zařízení, r = server.
  function merge(b, l, r, k, parent) {
    if (same(l, b)) return copy(r);
    if (same(r, b)) return copy(l);
    if (l === undefined || r === undefined) return copy(l ?? r);
    if (k === 'qty' && parent?.cat) return +(Number(r) + Number(l) - Number(b || 0)).toFixed(4); // sklad: sečíst oba odběry
    if (Array.isArray(l) && Array.isArray(r)) {
      if (![...l, ...r].every(x => x && x.id)) return [...new Set([...r, ...l])];
      const map = a => new Map((a || []).map(x => [x.id, x]));
      const B = map(b), L = map(l), R = map(r);
      return [...new Set([...R.keys(), ...L.keys()])].map(id => merge(B.get(id), L.get(id), R.get(id))).filter(x => x !== undefined);
    }
    if (l && r && typeof l === 'object' && typeof r === 'object') {
      const out = {};
      for (const n of new Set([...Object.keys(r), ...Object.keys(l)])) {
        const v = merge(b?.[n], l[n], r[n], n, l);
        if (v !== undefined) out[n] = v;
      }
      return out;
    }
    return copy(l);
  }

  async function sync() {
    if (!ready || app.busy()) return;
    for (let i = 0; i < 5; i++) {
      const { data: row, error } = await pull();
      if (error) throw error;
      if (app.busy()) return; // otevřený formulář se nepřepisuje
      if (row && row.version !== ver) {
        const local = app.get();
        const next = !dirty || same(local, row.data) ? row.data : merge(base, local, row.data);
        base = copy(row.data); ver = row.version; dirty = !same(next, row.data);
        app.set(copy(next)); cache();
      }
      if (!row) { ver = 0; dirty = true; }
      if (!dirty) return status('Synchronizováno');
      const sent = copy(app.get());
      const q = ver
        ? sb.from('farm_state').update({ data: sent, version: ver + 1, updated_at: new Date().toISOString() }).eq('user_id', uid).eq('version', ver)
        : sb.from('farm_state').insert({ user_id: uid, data: sent, version: 1 });
      const res = await q.select('version');
      if (res.error && res.error.code !== '23505') throw res.error;
      if (res.data?.length) { base = sent; ver = res.data[0].version; dirty = !same(app.get(), sent); cache(); if (!dirty) return status('Synchronizováno'); }
    }
  }
  const run = () => queue = queue.then(sync).catch(() => status('Neodesláno, zkontrolujte připojení'));

  async function enter(user) {
    uid = user.id;
    let c = null;
    try { c = JSON.parse(localStorage.getItem(cacheKey())); } catch (e) {}
    if (c) { ({ base, ver, dirty } = c); app.set(c.data); }
    else {
      const { data: row, error } = await pull();
      if (error) { $('lmsg').textContent = 'Data se nenačetla: ' + error.message; return; }
      if (row) { base = copy(row.data); ver = row.version; app.set(row.data); }
      else { // prázdná databáze: nahrají se data z tohoto zařízení, pokud nějaká jsou
        let old = null;
        try { old = JSON.parse(localStorage.getItem('flidr-v2')); } catch (e) {}
        app.set(old || app.empty()); dirty = true;
      }
      cache();
    }
    ready = true;
    $('login').hidden = true;
    run();
  }

  async function start(a) {
    app = a;
    if (!window.supabase) { $('lmsg').textContent = 'Nenačetla se knihovna. Připojte se k internetu a obnovte stránku.'; return; }
    sb = window.supabase.createClient(SB_URL, SB_KEY);
    const login = async () => {
      $('lmsg').textContent = 'Přihlašuji…';
      const { data, error } = await sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('pass').value });
      if (error) { $('lmsg').textContent = 'Přihlášení se nezdařilo: ' + error.message; return; }
      $('pass').value = '';
      await enter(data.user);
    };
    $('lbtn').onclick = login;
    $('pass').onkeydown = e => { if (e.key === 'Enter') login(); };
    $('logout').onclick = async () => {
      await run();
      if (dirty) return status('Nejdřív se připojte, ať se změny odešlou');
      await sb.auth.signOut({ scope: 'local' });
      localStorage.removeItem(cacheKey()); localStorage.removeItem('flidr-v2');
      location.reload();
    };
    addEventListener('online', run);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
    setInterval(() => { if (!document.hidden) run(); }, 20000);
    const { data } = await sb.auth.getSession();
    if (data.session) await enter(data.session.user);
  }

  return { start, save() { dirty = true; cache(); run(); } };
})();
