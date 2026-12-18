/* Mtto A Inversores — app de campo para mantenimiento tipo A (Power Electronics HEC V1500 + MV Skid) */
'use strict';
const LS = (function(){try{const st=window.localStorage;st.setItem('__t','1');st.removeItem('__t');return st;}catch(e){const m={};return{getItem:k=>(k in m?m[k]:null),setItem:(k,v)=>{m[k]=String(v)},removeItem:k=>{delete m[k]}};}})();
const SS = (function(){try{const st=window.sessionStorage;st.setItem('__t','1');st.removeItem('__t');return st;}catch(e){const m={};return{getItem:k=>(k in m?m[k]:null),setItem:(k,v)=>{m[k]=String(v)},removeItem:k=>{delete m[k]}};}})();

// ============================ Utilidades ============================
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = n => String(n).padStart(2, '0');
const hoyStr = (d = new Date()) => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
const ahoraStr = (d = new Date()) => `${hoyStr(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const ctLabel = n => 'CT' + pad2(n);
const nomFoto = n => (Number(n) < 10 ? '0' : '') + String(n).replace('.', '-');   // 5 -> 05, 62.1 -> 62-1
const phId = n => 'ph' + String(n).replace('.', '_');
const limpiaNombre = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ._-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/ /g, '_');

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}
function cargando(msg) {
  const o = $('#overlay');
  if (msg === false) { o.classList.remove('show'); return; }
  $('#overlayMsg').textContent = msg; o.classList.add('show');
}
async function sha256(txt) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const pinHash = (nombre, pin) => sha256('mttoA|' + String(nombre).trim().toUpperCase() + '|' + String(pin).trim());

const EN_ARTIFACT = (() => { try { return !!(window.claude && typeof window.claude.use === 'function'); } catch (e) { return false; } })();

// Diálogo de confirmación propio (confirm() no funciona en todas las vistas)
function confirmar(msg, si = 'Sí, continuar', soloOk = false) {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlgc"><p></p><div class="fb"><button class="btn" data-r="0">Cancelar</button><button class="btn pri" data-r="1"></button></div></div>`;
    d.querySelector('p').textContent = msg; d.querySelector('[data-r="1"]').textContent = si;
    if (soloOk) d.querySelector('[data-r="0"]').remove();
    d.onclick = e => { const r = e.target.dataset ? e.target.dataset.r : undefined; if (r === undefined && e.target !== d) return; d.remove(); res(r === '1'); };
    document.body.appendChild(d);
  });
}

// ============================ IndexedDB ============================
const DB = {
  db: null,
  async open() {
    try { await DB._open(); }
    catch (e) {
      console.warn('IndexedDB no disponible, uso memoria', e);
      const mem = { visitas: new Map(), fotos: new Map(), kv: new Map() };
      DB.get = async (st, k) => mem[st].get(k);
      DB.put = async (st, v, k) => { mem[st].set(k === undefined ? v.id : k, v); };
      DB.del = async (st, k) => { mem[st].delete(k); };
      DB.all = async st => [...mem[st].values()];
      DB.keys = async st => [...mem[st].keys()];
    }
  },
  _open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('mttoA', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('visitas', { keyPath: 'id' });
        d.createObjectStore('fotos');
        d.createObjectStore('kv');
      };
      r.onsuccess = () => { DB.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = DB.db.transaction(store, mode); const s = t.objectStore(store);
      let out; const r = fn(s); if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  get: (st, k) => DB.tx(st, 'readonly', s => s.get(k)),
  put: (st, v, k) => DB.tx(st, 'readwrite', s => k === undefined ? s.put(v) : s.put(v, k)),
  del: (st, k) => DB.tx(st, 'readwrite', s => s.delete(k)),
  all: st => DB.tx(st, 'readonly', s => s.getAll()),
  keys: st => DB.tx(st, 'readonly', s => s.getAllKeys())
};
const fotoKey = (vid, n) => vid + '|' + n;

// ============================ Estado / Sync ============================
const S = {
  user: null,           // {nombre, rol}
  planta: LS.getItem('planta') || 'S1',
  tipo: '6M',   // solo semestral: genera los 4 formatos (INV 6M, SKID 6M, INV 3M, SKID 3M)
  anio: new Date().getFullYear(),
  q: new Date().getMonth() < 6 ? 2 : 4,   // solo existen Q2 y Q4
  remoto: { usuarios: [], cts: [], registros: [] },
  visita: null,
  fmtActivo: null
};
try { Object.assign(S.remoto, JSON.parse(LS.getItem('remoto') || '{}')); } catch (e) { }
try { S.user = JSON.parse(SS.getItem('user') || 'null'); } catch (e) { }

const periodoQ = () => 'Q' + S.q;
const periodoS = () => (S.q === 2 ? 'S1' : 'S2');
const periodoVisita = () => (S.tipo === '6M' ? periodoS() : periodoQ());
const visitaId = (planta, ct, tipo, per, anio) => `${planta}-${ctLabel(ct)}-${tipo}-${per}-${anio}`;

// ---------- Solo Wi-Fi ----------
// Android avisa si está en Wi-Fi o datos (navigator.connection.type). iPhone no lo dice:
// ahí la sincronización es manual, tocando el indicador de arriba y confirmando que hay Wi-Fi.
function tipoRed() { try { const c = navigator.connection; return c && c.type ? c.type : ''; } catch (e) { return ''; } }
function redPermitida() {
  if (!CONFIG.SOLO_WIFI) return true;
  const t = tipoRed();
  if (t) return t === 'wifi' || t === 'ethernet';
  return Number(SS.getItem('wifiHasta') || 0) > Date.now();   // permiso manual (iPhone)
}
async function sincManual() {
  if (!CONFIG.SCRIPT_URL) return;
  if (!navigator.onLine) return toast('Sin internet. Conéctate a una red Wi-Fi.');
  const t = tipoRed();
  if (t && !redPermitida()) return toast('Estás con datos móviles. La app solo sincroniza con Wi-Fi.', 4000);
  if (!t && !redPermitida()) {
    if (!(await confirmar('La app solo sincroniza con Wi-Fi. ¿Estás conectado a una red Wi-Fi ahora?', 'Sí, sincronizar'))) return;
    SS.setItem('wifiHasta', String(Date.now() + 15 * 60000));   // 15 minutos
  }
  toast('Sincronizando…');
  await Sync.bajar(); Sync.vaciar(); Drive.procesar(); pintaSync();
  if (!S.user) vistaLogin(); else if (!S.visita && $('.grid')) vistaInicio();
}
try { if (navigator.connection) navigator.connection.addEventListener('change', () => { pintaSync(); if (Sync.online()) { Sync.vaciar(); Sync.bajar(); Drive.procesar(); } }); } catch (e) { }

const Sync = {
  online: () => !!CONFIG.SCRIPT_URL && navigator.onLine && redPermitida(),
  cola() { try { return JSON.parse(LS.getItem('cola') || '[]'); } catch (e) { return []; } },
  setCola(c) { LS.setItem('cola', JSON.stringify(c)); pintaSync(); },
  async bajar() {
    if (!Sync.online()) return false;
    try {
      const r = await fetch(CONFIG.SCRIPT_URL + '?action=estado&t=' + Date.now());
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'error');
      S.remoto = { usuarios: j.usuarios || [], cts: j.cts || [], registros: j.registros || [], firmas: j.firmas || [] };
      LS.setItem('remoto', JSON.stringify(S.remoto));
      LS.setItem('ultimaSync', String(Date.now())); pintaSync();
      revisarSesion();
      await limpiarBorrados();
      return true;
    } catch (e) { console.warn('bajar', e); return false; }
  },
  enviar(action, data) {
    const c = Sync.cola(); c.push({ action, data, ts: Date.now() }); Sync.setCola(c);
    Sync.vaciar();
  },
  async vaciar() {
    if (!Sync.online() || Sync._busy) return;
    Sync._busy = true;
    try {
      let c = Sync.cola();
      while (c.length) {
        const it = c[0];
        const r = await fetch(CONFIG.SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(it) });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error || 'error');
        c = Sync.cola(); c.shift(); LS.setItem('ultimaSync', String(Date.now())); Sync.setCola(c);
      }
    } catch (e) { console.warn('sync', e); }
    Sync._busy = false; pintaSync();
  }
};
function horaSync() {
  const t = Number(LS.getItem('ultimaSync') || 0); if (!t) return '';
  const d = new Date(t); const hoy = new Date();
  const h = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return d.toDateString() === hoy.toDateString() ? h : `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} ${h}`;
}
function pintaSync() {
  const el = $('#syncState'); if (!el) return;
  const n = Sync.cola().length + Drive.cola().length; const h = horaSync();
  const ult = h ? `Últ. sinc. ${h}` : 'Sin sincronizar';
  el.title = h ? 'Última sincronización con Google Sheets: ' + h : 'Aún no se ha sincronizado';
  if (!CONFIG.SCRIPT_URL) { el.textContent = 'Modo local'; el.className = 'sync off'; return; }
  if (!navigator.onLine) { el.innerHTML = `Sin internet<br>${esc(ult)}${n ? ` · ${n} pend.` : ''}`; el.className = 'sync off'; return; }
  if (!redPermitida()) {
    el.innerHTML = tipoRed() ? `Datos móviles: no sincroniza<br>${esc(ult)}${n ? ` · ${n} pend.` : ''}` : `Solo Wi-Fi · toca para sincronizar<br>${esc(ult)}${n ? ` · ${n} pend.` : ''}`;
    el.className = 'sync pend'; return;
  }
  el.innerHTML = n ? `Enviando ${n}…<br>${esc(ult)}` : `Sincronizado<br>${esc(ult)}`; el.className = n ? 'sync pend' : 'sync ok';
}
setInterval(() => { if (Sync.online()) { Sync.vaciar(); Sync.bajar(); } pintaSync(); }, 120000);
window.addEventListener('online', () => { pintaSync(); Sync.vaciar(); });
window.addEventListener('offline', pintaSync);

// Si un mantenimiento se borró de la hoja "Registros", se borra también de este celular.
// Para no borrar algo que aún no llega a la hoja, se exige: sin envíos pendientes de esa visita
// y que falte en 2 descargas seguidas.
async function limpiarBorrados() {
  if (!CONFIG.SCRIPT_URL) return;
  const ids = new Set((S.remoto.registros || []).map(r => r.id));
  const pend = new Set(Sync.cola().filter(x => x.action === 'visita').map(x => x.data && x.data.id));
  const pendDrive = Drive.cola();
  let borrados = 0;
  for (const v of await DB.all('visitas')) {
    if (ids.has(v.id)) { if (v.falta) { v.falta = 0; await DB.put('visitas', v); } continue; }
    if (pend.has(v.id) || pendDrive.some(u => u.startsWith(v.id + '|'))) continue;
    v.falta = (v.falta || 0) + 1;
    if (v.falta < 2) { await DB.put('visitas', v); continue; }
    for (const ph of FOTOS) await DB.del('fotos', fotoKey(v.id, ph.n));
    await DB.del('visitas', v.id); borrados++;
    if (S.visita && S.visita.id === v.id) { S.visita = null; toast('Este mantenimiento se borró en Google Sheets', 5000); vistaInicio(); }
  }
  if (borrados && !S.visita && $('.grid')) vistaInicio();
}

// Datos del CT: local > remoto > defecto
async function datosCT(planta, ct) {
  const loc = (await DB.get('kv', 'ct|' + planta + '|' + ct)) || null;
  const rem = S.remoto.cts.find(x => x.planta === planta && Number(x.ct) === Number(ct));
  // Sin valores por defecto: no todos los inversores son del mismo modelo; el técnico los captura una vez por CT
  return Object.assign({ serie: '', modelo: '', potencia: '' }, rem ? { serie: rem.serie || '', modelo: rem.modelo || '', potencia: rem.potencia || '' } : {}, loc || {});
}
async function guardaCT(planta, ct, d) {
  await DB.put('kv', d, 'ct|' + planta + '|' + ct);
  Sync.enviar('ct', { planta, ct, serie: d.serie, modelo: d.modelo, potencia: d.potencia, por: S.user?.nombre || '' });
}

// ============================ Vistas ============================
const app = () => $('#app');

function header(titulo, back) {
  return `<header class="top">
    ${back ? `<button class="ic" onclick="${back}" aria-label="Regresar">‹</button>` : `<img class="logo" src="icons/logo-grupo-ortiz.png" alt="Grupo Ortiz">`}
    <div class="ttl"><b>${esc(titulo)}</b><small>${esc(S.user ? S.user.nombre : CONFIG.EMPRESA)}${S.user && rol() !== 'TECNICO' ? ` · ${esSupervisor() ? 'Supervisor (solo consulta)' : 'Admin'}` : ''}</small></div>
    <span id="syncState" class="sync" onclick="sincManual()" role="button" title="Sincronizar"></span>
  </header>`;
}

// ---------- Roles ----------
// ADMIN: todo · TECNICO: ve todo, solo abre/trabaja sus mantenimientos · SUPERVISOR: solo consulta
const rol = () => String((S.user && S.user.rol) || 'TECNICO').trim().toUpperCase();
const esAdmin = () => rol() === 'ADMIN';
const esSupervisor = () => rol() === 'SUPERVISOR';
const esMio = tec => !tec || String(tec).toUpperCase() === S.user.nombre;
const puedeVer = reg => esAdmin() || esSupervisor() || esMio(reg && reg.tecnico);

// ---------- Firma del técnico (se registra una vez) ----------
const firmaKey = () => 'firma|' + (S.user ? S.user.nombre : '');
function getFirma() {
  const loc = LS.getItem(firmaKey()); if (loc) return loc;
  const r = (S.remoto.firmas || []).find(x => S.user && x.nombre === S.user.nombre);
  if (r && r.firma) { LS.setItem(firmaKey(), r.firma); return r.firma; }
  return null;
}
function vistaFirma(primera) {
  const actual = getFirma();
  app().innerHTML = header(primera ? 'Registra tu firma' : 'Mi firma', primera ? '' : 'vistaInicio()') + `
  <main>
    <div class="card">
      <h4>${primera ? 'Antes de comenzar, registra tu firma' : 'Cambiar mi firma'}</h4>
      <p class="hint">Se guarda una sola vez y se pone sola en todos los reportes PDF de ${esc(S.user.nombre)}. El Excel de PE no se modifica.</p>
      ${actual && !primera ? `<p class="hint">Firma actual:</p><img class="firmaimg" src="${actual}" alt="Firma actual">` : ''}
      <p class="hint">Firma con el dedo dentro del recuadro:</p>
      <canvas id="firma" class="firma"></canvas>
      <div class="fb"><button class="btn sm" id="fLimpia">Borrar</button></div>
    </div>
    <button class="btn pri big" id="fGuardar">Guardar firma</button>
  </main>`;
  pintaSync();
  const cv = $('#firma'); const r = cv.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr); g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1d1d1b';
  let pint = false, trazos = 0;
  const pos = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  cv.onpointerdown = e => { pint = true; trazos++; cv.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...pos(e)); };
  cv.onpointermove = e => { if (!pint) return; g.lineTo(...pos(e)); g.stroke(); };
  cv.onpointerup = () => { pint = false; };
  $('#fLimpia').onclick = () => { g.clearRect(0, 0, cv.width, cv.height); trazos = 0; };
  $('#fGuardar').onclick = () => {
    if (!trazos) return toast('Firma dentro del recuadro');
    const o = document.createElement('canvas'); o.width = 500; o.height = Math.round(500 * cv.height / cv.width);
    o.getContext('2d').drawImage(cv, 0, 0, o.width, o.height);
    const url = o.toDataURL('image/png');
    LS.setItem(firmaKey(), url);
    Sync.enviar('firma', { nombre: S.user.nombre, firma: url });
    toast('Firma guardada'); vistaInicio();
  };
}

// ---------- Login ----------
// Usuarios de prueba SOLO para la vista sin Google Sheets (con SCRIPT_URL no se usan)
const USUARIOS_DEMO = [{ nombre: 'LEONARDO GUZMAN LOPEZ', pin: '1234', rol: 'ADMIN' }, { nombre: 'TECNICO DE PRUEBA', pin: '0000', rol: 'TECNICO' }, { nombre: 'SUPERVISOR DE PRUEBA', pin: '1111', rol: 'SUPERVISOR' }];
async function listaUsuarios() {
  if (CONFIG.SCRIPT_URL) return S.remoto.usuarios || [];
  return Promise.all(USUARIOS_DEMO.map(async u => ({ nombre: u.nombre, rol: u.rol, pinHash: await pinHash(u.nombre, u.pin) })));
}
async function vistaLogin() {
  cargando('Cargando usuarios…');
  await Sync.bajar();
  cargando(false);
  const usuarios = await listaUsuarios();
  const demo = !CONFIG.SCRIPT_URL;
  const ult = LS.getItem('ultimoUsuario') || '';
  app().innerHTML = `
  <div class="login">
    <div class="brand"><img class="logo big" src="icons/logo-grupo-ortiz.png" alt="Grupo Ortiz"><h1>${esc(CONFIG.APP_NOMBRE)}</h1><p>${esc(CONFIG.EMPRESA)} · Power Electronics HEC V1500</p></div>
    <div class="card">
      ${demo ? `<p class="hint">Vista de prueba (sin Google Sheets). Usuarios de prueba: LEONARDO GUZMAN LOPEZ (admin) · PIN 1234, TECNICO DE PRUEBA · PIN 0000, SUPERVISOR DE PRUEBA · PIN 1111.</p>` : ''}
      <label>Usuario<select id="lgNombre">${usuarios.length
      ? '<option value="">Elige tu nombre…</option>' + usuarios.map(u => `<option ${u.nombre === ult ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')
      : '<option value="">Sin usuarios: conéctate a Wi-Fi la primera vez</option>'}</select></label>
      ${!usuarios.length && CONFIG.SCRIPT_URL ? '<button class="btn" id="lgWifi" style="width:100%;margin-bottom:8px">Descargar usuarios (con Wi-Fi)</button>' : ''}
      <label>PIN<input id="lgPin" type="password" inputmode="numeric" maxlength="8" placeholder="••••" autocomplete="off"></label>
      <button class="btn pri" id="lgBtn">Entrar</button>
      <p class="hint">Solo pueden entrar los usuarios dados de alta por el responsable de O&M, con el PIN que se les asignó.</p>
    </div>
  </div>`;
  if ($('#lgWifi')) $('#lgWifi').onclick = () => sincManual();
  $('#lgBtn').onclick = async () => {
    const nombre = $('#lgNombre').value; const pin = $('#lgPin').value.trim();
    if (!nombre) return toast('Elige tu nombre de la lista');
    if (!pin) return toast('Escribe tu PIN');
    const u = usuarios.find(x => x.nombre === nombre);
    if (!u || u.pinHash !== await pinHash(nombre, pin)) { $('#lgPin').value = ''; return toast('PIN incorrecto'); }
    S.user = { nombre: u.nombre, rol: u.rol, h: u.pinHash };
    SS.setItem('user', JSON.stringify(S.user)); LS.setItem('ultimoUsuario', u.nombre);
    if (esSupervisor() || getFirma()) vistaInicio(); else vistaFirma(true);
  };
  $('#lgPin').addEventListener('keydown', e => { if (e.key === 'Enter') $('#lgBtn').click(); });
}
// Si el responsable da de baja al usuario o le cambia el PIN, se cierra su sesión
function revisarSesion() {
  if (!S.user || !CONFIG.SCRIPT_URL || !(S.remoto.usuarios || []).length) return;
  const u = S.remoto.usuarios.find(x => x.nombre === S.user.nombre);
  if (!u || (S.user.h && u.pinHash !== S.user.h)) {
    SS.removeItem('user'); S.user = null; toast('Tu acceso cambió. Entra de nuevo con tu PIN.', 5000); vistaLogin();
  }
}

// ---------- Inicio: selección de planta / tipo / CT ----------
async function vistaInicio() {
  S.visita = null; S.tipo = '6M';
  const visitas = await DB.all('visitas');
  const per = periodoVisita();
  const pl = CONFIG.PLANTAS[S.planta];
  const est = {};
  for (const r of S.remoto.registros) {
    if (r.planta === S.planta && r.tipo === S.tipo && r.periodo === per && Number(r.anio) === S.anio) est[Number(r.ct)] = { estado: r.estado, tec: r.tecnico, fotos: r.fotos, req: r.requeridas };
  }
  for (const v of visitas) {
    if (v.planta === S.planta && v.tipo === S.tipo && v.periodo === per && v.anio === S.anio && tieneAvance(v)) {
      const p = progreso(v);
      est[v.ct] = { estado: v.estado, tec: v.tecnico, fotos: p.fotos, req: p.req, local: true };
    }
  }
  const tot = pl.cts; const term = Object.values(est).filter(e => e.estado === 'TERMINADO').length;
  const proc = Object.values(est).filter(e => e.estado !== 'TERMINADO').length;
  app().innerHTML = header(CONFIG.APP_NOMBRE) + `
  <main>
    <div class="seg">${Object.entries(CONFIG.PLANTAS).map(([k, p]) => `<button class="${k === S.planta ? 'on' : ''}" data-pl="${k}">${p.nombre}</button>`).join('')}</div>
    <div class="row per">
      <label>Año<select id="selAnio">${[S.anio - 1, S.anio, S.anio + 1].map(a => `<option ${a === S.anio ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
      <label>Periodo<select id="selQ">${[2, 4].map(q => `<option value="${q}" ${q === S.q ? 'selected' : ''}>Q${q} · S${q / 2}</option>`).join('')}</select></label>
      <div class="perbox">Periodo<b>${per}-${S.anio}</b></div>
    </div>
    <div class="stats">
      <div><b>${term}</b><span>Terminados</span></div>
      <div><b>${proc}</b><span>En proceso</span></div>
      <div><b>${tot - term - proc}</b><span>Pendientes</span></div>
    </div>
    <div class="bar"><i style="width:${(term / tot * 100).toFixed(1)}%"></i></div>
    <h3 class="sec">${pl.nombre} · Mantenimiento A (6M + 3M) — toca un CT</h3>
    <div class="grid">
      ${Array.from({ length: tot }, (_, i) => i + 1).map(n => {
    const e = est[n]; const cls = !e ? '' : e.estado === 'TERMINADO' ? 'done' : 'prog';
    return `<button class="ct ${cls}" data-ct="${n}"><b>${ctLabel(n)}</b><small>${e ? (e.estado === 'TERMINADO' ? '✓ ' : '') + (e.fotos ?? 0) + '/' + (e.req ?? '') : ''}</small></button>`;
  }).join('')}
    </div>
    <div class="leg"><span class="ct"></span>Pendiente <span class="ct prog"></span>En proceso <span class="ct done"></span>Terminado</div>
    <button class="btn big" id="btnHist">📋 Historial de mantenimientos</button>
    <div class="fb fin">${esSupervisor() ? '' : '<button class="btn" id="btnFirma">✍️ Mi firma</button>'}<button class="btn" id="btnSalir">Cerrar sesión</button></div>
  </main>`;
  pintaSync();
  app().querySelectorAll('[data-pl]').forEach(b => b.onclick = () => { S.planta = b.dataset.pl; LS.setItem('planta', S.planta); vistaInicio(); });
  $('#selAnio').onchange = e => { S.anio = Number(e.target.value); vistaInicio(); };
  $('#selQ').onchange = e => { S.q = Number(e.target.value); vistaInicio(); };
  app().querySelectorAll('[data-ct]').forEach(b => b.onclick = () => abrirVisita(Number(b.dataset.ct), est[Number(b.dataset.ct)]));
  if ($('#btnFirma')) $('#btnFirma').onclick = () => vistaFirma(false);
  $('#btnHist').onclick = () => vistaHistorial();
  $('#btnSalir').onclick = () => { SS.removeItem('user'); S.user = null; vistaLogin(); };
  if (Sync.online()) Sync.bajar().then(ok => { if (ok && !S.visita && $('.grid')) { /* refresco silencioso */ } });
}

// ---------- Visita ----------
function nuevaVisita(ct, ctInfo) {
  const per = periodoVisita();
  const v = {
    id: visitaId(S.planta, ct, S.tipo, per, S.anio), planta: S.planta, ct, tipo: S.tipo, periodo: per,
    periodoQ: periodoQ(), periodoS: periodoS(), anio: S.anio,
    tecnico: S.user.nombre, inicio: '', iniciado: false, fin: '', estado: 'EN PROCESO',
    ctInfo, status: {}, coment: {}, tiempo: {}, fotos: {}, firma: null, fecha: hoyStr()
  };
  for (const f of TIPOS[S.tipo].formatos) v.status[f] = FORMATOS[f].checklist.map(() => null);   // sin respuesta: el técnico elige OK o NO OK
  return v;
}
async function abrirVisita(ct, remotoEst) {
  const per = periodoVisita();
  const id = visitaId(S.planta, ct, S.tipo, per, S.anio);
  // Supervisor: solo consulta
  if (esSupervisor()) {
    const reg = (await historialDatos()).find(r => r.id === id);
    if (reg) return vistaDetalle(id, reg, true);
    return toast(`${ctLabel(ct)} aún no tiene mantenimiento. Tu perfil es solo de consulta.`);
  }
  // Técnico: solo entra a sus mantenimientos
  if (!esAdmin() && remotoEst && !esMio(remotoEst.tec)) {
    return toast(`${ctLabel(ct)} es de ${remotoEst.tec}. Solo puedes entrar a tus mantenimientos.`, 4000);
  }
  if (!getFirma()) { toast('Primero registra tu firma'); return vistaFirma(true); }
  let v = await DB.get('visitas', id);
  if (v && !esAdmin() && tieneAvance(v) && !esMio(v.tecnico)) return toast(`${ctLabel(ct)} es de ${v.tecnico}. Solo puedes entrar a tus mantenimientos.`, 4000);
  if (!v) {
    let rehacer = false;
    if (remotoEst && !remotoEst.local) {
      const reg = (S.remoto.registros || []).find(r => r.id === id);
      if (remotoEst.estado === 'TERMINADO' && reg) return vistaDetalle(id, reg, true);   // ya terminado: se muestra, no se reinicia
      const mio = remotoEst.tec === S.user.nombre;
      const msg = mio
        ? `${ctLabel(ct)} lo empezaste en otro celular o en otra ventana del navegador (por ejemplo, de incógnito). Las fotos que tomaste se quedaron allí. ¿Empezar de nuevo en este celular?`
        : `${ctLabel(ct)} está EN PROCESO por ${remotoEst.tec} en otro celular (las fotos están allá). ¿Empezar aquí de todos modos?`;
      if (!(await confirmar(msg, 'Empezar aquí'))) return;
      rehacer = true;
    }
    v = nuevaVisita(ct, await datosCT(S.planta, ct));
    if (rehacer) v.rehacer = true;
    await DB.put('visitas', v);
    sincVisita(v);
  }
  S.visita = v;
  S.fmtActivo = TIPOS[v.tipo].formatos[0];
  vistaVisita();
}
// ---------- Historial ----------
function fechaNum(t) { const m = String(t || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime() : 0; }
const H = { planta: '', tipo: '', anio: '', ct: '' };
async function historialDatos() {
  const mapa = {};
  for (const r of S.remoto.registros || []) if (r.id) mapa[r.id] = Object.assign({ remoto: true }, r);
  for (const v of await DB.all('visitas')) {
    if (!tieneAvance(v)) continue;
    const p = progreso(v);
    mapa[v.id] = { id: v.id, planta: v.planta, ct: v.ct, tipo: v.tipo, periodo: v.periodo, anio: v.anio, estado: v.estado, tecnico: v.tecnico,
      inicio: v.inicio, fin: v.fin, fotos: p.fotos, requeridas: p.req, noOk: p.noOk, local: true };
  }
  return Object.values(mapa).sort((a, b) => (fechaNum(b.fin || b.inicio) - fechaNum(a.fin || a.inicio)));
}
async function vistaHistorial() {
  const todo = await historialDatos();
  const anios = [...new Set(todo.map(r => String(r.anio)))].sort().reverse();
  const lista = todo.filter(r => (!H.planta || r.planta === H.planta) && (!H.tipo || r.tipo === H.tipo) && (!H.anio || String(r.anio) === H.anio) && (!H.ct || !/\d/.test(H.ct) || Number(H.ct.replace(/\D/g, '')) === Number(r.ct)));
  const sel = (id, val, ops) => `<select id="${id}">${ops.map(([v, t]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  app().innerHTML = header('Historial', 'vistaInicio()') + `
  <main>
    <div class="row fil">
      <label>Planta${sel('hPl', H.planta, [['', 'Todas'], ...Object.entries(CONFIG.PLANTAS).map(([k, p]) => [k, p.nombre])])}</label>
      <label>Tipo${sel('hTp', H.tipo, [['', 'Todos'], ...Object.entries(TIPOS).map(([k, t]) => [k, t.nombre])])}</label>
    </div>
    <div class="row fil">
      <label>Año${sel('hAn', H.anio, [['', 'Todos'], ...anios.map(a => [a, a])])}</label>
      <label>CT<input id="hCt" value="${esc(H.ct)}" placeholder="Ej. 05" inputmode="numeric"></label>
    </div>
    <p class="hint">${lista.length} mantenimiento(s) · ordenados del más reciente al más antiguo</p>
    ${lista.length ? lista.map(r => `<button class="hist ${puedeVer(r) ? '' : 'lock'}" data-id="${esc(r.id)}">
      <div class="hl"><b>${puedeVer(r) ? '' : '🔒 '}${esc(CONFIG.PLANTAS[r.planta]?.nombre || r.planta)} · ${ctLabel(r.ct)}</b>
        <span class="est ${r.estado === 'TERMINADO' ? 'ok' : 'pr'}">${r.estado === 'TERMINADO' ? 'Terminado' : 'En proceso'}</span></div>
      <div>${esc(TIPOS[r.tipo]?.nombre || r.tipo)} · ${esc(r.periodo)}-${esc(r.anio)} · ${esc(r.tecnico || '')}</div>
      <small>Inicio: ${esc(r.inicio || '—')}${r.fin ? ` · Fin: ${esc(r.fin)}` : ''}</small>
      <small>Fotos ${esc(r.fotos ?? 0)}/${esc(r.requeridas ?? '')}${Number(r.noOk) ? ` · <span class="bad">${esc(r.noOk)} NO OK</span>` : ''}${r.local ? ' · en este celular' : ''}</small>
    </button>`).join('') : '<div class="card"><p class="hint">Aún no hay mantenimientos con estos filtros.</p></div>'}
  </main>`;
  pintaSync();
  const f = () => { H.planta = $('#hPl').value; H.tipo = $('#hTp').value; H.anio = $('#hAn').value; H.ct = $('#hCt').value.trim(); vistaHistorial(); };
  ['#hPl', '#hTp', '#hAn'].forEach(x => $(x).onchange = f); $('#hCt').onchange = f;
  app().querySelectorAll('.hist').forEach(b => b.onclick = () => {
    const reg = todo.find(r => r.id === b.dataset.id);
    if (!puedeVer(reg)) return toast(`Este mantenimiento es de ${reg.tecnico}. Solo puedes entrar a los tuyos.`, 4000);
    vistaDetalle(b.dataset.id, reg);
  });
}
async function vistaDetalle(id, reg, desdeInicio) {
  const v = await DB.get('visitas', id);
  const pl = CONFIG.PLANTAS[reg.planta]?.nombre || reg.planta;
  // línea de tiempo: inicio, check list, fotos, fin
  let ev = [];
  if (v) {
    ev.push({ t: v.inicio, x: 'Inicio del mantenimiento', k: 'ini' });
    for (const [n, h] of Object.entries(v.fotos)) { const ph = FOTOS.find(p => p.n === Number(n)); ev.push({ t: h, x: `Foto ${n} · ${ph ? ph.d : ''}`, s: ph ? `${FORMATOS[ph.f].corto} · ${ph.h}` : '', k: 'foto' }); }
    for (const [f, hs] of Object.entries(v.statusHora || {})) (hs || []).forEach((h, i) => { if (h) ev.push({ t: h, x: `${FORMATOS[f].corto} · punto ${i + 1}: ${v.status[f][i]}`, s: FORMATOS[f].checklist[i].t, k: v.status[f][i] === 'NO OK' ? 'no' : 'chk' }); });
    if (v.fin) ev.push({ t: v.fin, x: 'Reporte generado (terminado)', k: 'fin' });
  } else if (reg.detalle) {
    ev = String(reg.detalle).split(';').map(x => x.trim()).filter(Boolean).map(x => { const m = x.match(/^IMG(\d+(?:\.\d+)?)\s+(.*)$/); const ph = m && FOTOS.find(p => p.n === Number(m[1])); return { t: m ? m[2] : '', x: m ? `Foto ${Number(m[1])} · ${ph ? ph.d : ''}` : x, k: 'foto' }; });
    if (reg.inicio) ev.push({ t: reg.inicio, x: 'Inicio del mantenimiento', k: 'ini' });
    if (reg.fin) ev.push({ t: reg.fin, x: 'Reporte generado (terminado)', k: 'fin' });
  }
  ev.sort((a, b) => fechaNum(a.t) - fechaNum(b.t) || (a.k === 'ini' ? -1 : b.k === 'ini' ? 1 : a.k === 'fin' ? 1 : b.k === 'fin' ? -1 : 0));
  let dia = '';
  const noOk = v ? TIPOS[v.tipo].formatos.flatMap(f => v.status[f].map((st, i) => st === 'NO OK' ? `${FORMATOS[f].corto} · ${FORMATOS[f].checklist[i].t}` : null).filter(Boolean)) : [];
  const coms = v ? Object.entries(v.coment).filter(([k, t]) => t).map(([k, t]) => {
    if (k.startsWith('corr')) return `Corrección foto ${k.slice(4)}: ${t}`;
    const [f, cell] = k.split('|'); const c = FORMATOS[f]?.comentarios.find(x => x.cell === cell); return `${FORMATOS[f]?.corto || f} · ${c ? c.t : cell}: ${t}`;
  }) : [];
  app().innerHTML = header(`${pl} · ${ctLabel(reg.ct)}`, desdeInicio ? 'vistaInicio()' : 'vistaHistorial()') + `
  <main>
    <div class="vhead">
      <div><b>${esc(TIPOS[reg.tipo]?.nombre || reg.tipo)}</b> · ${esc(reg.periodo)}-${esc(reg.anio)} · <span class="${reg.estado === 'TERMINADO' ? 'ok' : 'bad'}">${reg.estado === 'TERMINADO' ? 'TERMINADO' : 'EN PROCESO'}</span></div>
      <small>Técnico: ${esc(reg.tecnico || '—')}${v && v.ctInfo.serie ? ` · Serie ${esc(v.ctInfo.serie)}` : ''}</small><br>
      <small>Inicio: ${esc(reg.inicio || '—')} · Fin: ${esc(reg.fin || '—')}</small><br>
      <small>Fotos ${esc(reg.fotos ?? 0)}/${esc(reg.requeridas ?? '')}${Number(reg.noOk) ? ` · <span class="bad">${esc(reg.noOk)} NO OK</span>` : ''}</small>
      ${(() => { const d = v ? v.drive : (reg.drive ? { estado: 'GUARDADO', url: reg.drive } : null); const x = d && textoDrive(d); return x ? `<div class="drive ${x.c}">${esc(x.t)}${x.url && /^https:\/\//.test(x.url) ? ` · <a href="${esc(x.url)}" target="_blank" rel="noopener">Abrir carpeta</a>` : ''}</div>` : ''; })()}
    </div>
    ${esSupervisor() ? `<div class="card"><p class="hint">Perfil de supervisor: solo consulta.</p></div>` : v ? `<div class="fb">
      <button class="btn pri" id="dAbrir">${v.estado === 'TERMINADO' ? 'Ver / volver a generar ZIP' : 'Continuar mantenimiento'}</button></div>` :
      `<div class="card"><p class="hint">${reg.estado === 'TERMINADO' ? `Este mantenimiento ya se terminó${reg.tecnico ? ` (${esc(reg.tecnico)})` : ''}. Los documentos y las fotos están en Google Drive${reg.drive ? '' : ' y en el celular donde se hizo'}.` : `Este mantenimiento está en proceso en el celular de ${esc(reg.tecnico || 'otro técnico')}.`}</p>
        ${esAdmin() && reg.estado === 'TERMINADO' ? `<div class="fb"><button class="btn sm" id="dRehacer">Rehacer este mantenimiento</button></div>` : ''}</div>`}
    ${noOk.length ? `<div class="card warn"><h4>Puntos NO OK</h4><ul>${noOk.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    ${coms.length ? `<div class="card"><h4>Comentarios</h4><ul>${coms.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    <h3 class="sec">¿Qué se hizo y cuándo?</h3>
    <div class="card tl">${ev.length ? ev.map(e => { const d = String(e.t).split(' ')[0]; const enc = d !== dia ? `<div class="tld">${esc(d)}</div>` : ''; dia = d;
      return `${enc}<div class="tle ${e.k}"><span>${esc(String(e.t).split(' ')[1] || '')}</span><div><b>${esc(e.x)}</b>${e.s ? `<small>${esc(e.s)}</small>` : ''}</div></div>`; }).join('') : '<p class="hint">Sin detalle de horas.</p>'}</div>
  </main>`;
  pintaSync();
  if (!v && $('#dRehacer')) $('#dRehacer').onclick = async () => {
    if (!(await confirmar(`¿Rehacer el mantenimiento de ${ctLabel(reg.ct)} (${reg.periodo}-${reg.anio}) desde cero en este celular? Se tendrán que tomar todas las fotos otra vez y el reporte nuevo reemplazará al anterior.`, 'Rehacer'))) return;
    S.planta = reg.planta; S.tipo = reg.tipo; S.anio = Number(reg.anio); S.q = /2|S1/.test(reg.periodo) ? 2 : 4;
    const n = nuevaVisita(Number(reg.ct), await datosCT(reg.planta, Number(reg.ct)));
    n.id = id; n.periodo = reg.periodo; n.rehacer = true;
    await DB.put('visitas', n); sincVisita(n);
    S.visita = n; S.fmtActivo = TIPOS[n.tipo].formatos[0]; vistaVisita();
  };
  if (v && $('#dAbrir')) $('#dAbrir').onclick = () => { S.visita = v; S.fmtActivo = TIPOS[v.tipo].formatos[0]; v.estado === 'TERMINADO' ? vistaCierre() : vistaVisita(); };
}

function fotosDeVisita(v) { const fs = TIPOS[v.tipo].formatos; return FOTOS.filter(p => fs.includes(p.f)); }
// ¿El técnico ya hizo algo? (foto, OK/NO OK, comentario o tiempo). Si no, el CT sigue como pendiente.
function tieneAvance(v) {
  return Object.keys(v.fotos || {}).length > 0 || Object.values(v.status || {}).flat().some(Boolean)
    || Object.values(v.coment || {}).some(t => (t || '').trim()) || Object.values(v.tiempo || {}).some(Boolean) || v.estado === 'TERMINADO';
}
function progreso(v) {
  const ps = fotosDeVisita(v);
  const req = ps.filter(p => !p.opt);
  const tom = req.filter(p => v.fotos[p.n]).length;
  const noOk = Object.values(v.status).flat().filter(s => s === 'NO OK').length;
  return { fotos: tom, req: req.length, extra: ps.filter(p => p.opt && v.fotos[p.n]).length, noOk };
}
async function guardaVisita() {
  const v = S.visita;
  if (v.iniciado === false && tieneAvance(v)) { v.iniciado = true; v.inicio = ahoraStr(); }
  await DB.put('visitas', v);
}
let _syncT;
function sincVisita(v, inmediato) {
  if (!tieneAvance(v)) return;   // no se marca EN PROCESO hasta que haya avance real
  const enviar = () => {
    const p = progreso(v);
    Sync.enviar('visita', {
      id: v.id, planta: v.planta, ct: v.ct, tipo: v.tipo, periodo: v.periodo, anio: v.anio, estado: v.estado,
      tecnico: v.tecnico, inicio: v.inicio, fin: v.fin, fotos: p.fotos, requeridas: p.req, noOk: p.noOk,
      comentarios: Object.values(v.coment).filter(Boolean).join(' | ').slice(0, 1000),
      drive: v.drive && v.drive.url || '',
      rehacer: !!v.rehacer,
      detalle: Object.entries(v.fotos).sort((a, b) => fechaNum(a[1]) - fechaNum(b[1])).map(([n, h]) => `IMG${pad2(n)} ${h}`).join('; ')
    });
  };
  clearTimeout(_syncT);
  if (inmediato) enviar(); else _syncT = setTimeout(enviar, 4000);
}

async function migrarFotos(v) {
  let cambio = false;
  for (const [viejo, nuevo] of [[45, 45.1], [62, 62.1]]) {
    if (v.fotos[viejo] && !v.fotos[nuevo]) {
      const b = await DB.get('fotos', fotoKey(v.id, viejo));
      if (b) await DB.put('fotos', b, fotoKey(v.id, nuevo));
      await DB.del('fotos', fotoKey(v.id, viejo));
      v.fotos[nuevo] = v.fotos[viejo]; delete v.fotos[viejo]; cambio = true;
    }
  }
  if (cambio) await DB.put('visitas', v);
}
async function vistaVisita() {
  const v = S.visita;
  await migrarFotos(v); const fs = TIPOS[v.tipo].formatos; const f = S.fmtActivo; const F = FORMATOS[f];
  const p = progreso(v); const pl = CONFIG.PLANTAS[v.planta];
  const fotosF = FOTOS.filter(x => x.f === f);
  const faltF = fmt => FOTOS.filter(x => x.f === fmt && !x.opt && !v.fotos[x.n]).length + v.status[fmt].filter(x => !x).length + (Number(v.tiempo[fmt]) > 0 ? 0 : 1);
  app().innerHTML = header(`${pl.nombre} · ${ctLabel(v.ct)}`, 'vistaInicio()') + `
  <main>
    <div class="vhead">
      <div><b>${TIPOS[v.tipo].nombre}</b> · ${v.periodo}-${v.anio}${v.estado === 'TERMINADO' ? ' · <span class="ok">TERMINADO</span>' : ''}</div>
      <div class="bar"><i style="width:${(p.fotos / p.req * 100).toFixed(1)}%"></i></div>
      <small>Fotos obligatorias ${p.fotos}/${p.req}${p.extra ? ` · ${p.extra} opcionales` : ''}${p.noOk ? ` · <span class="bad">${p.noOk} NO OK</span>` : ''}</small>
    </div>
    <details class="card ctinfo" ${v.ctInfo.serie && v.ctInfo.modelo && v.ctInfo.potencia ? '' : 'open'}><summary>Datos del inversor <small>${v.ctInfo.serie && v.ctInfo.modelo && v.ctInfo.potencia ? esc(`${v.ctInfo.modelo} · ${v.ctInfo.potencia} · ${v.ctInfo.serie}`) : '<span class="bad">faltan datos</span>'}</small></summary>
      <label>Número de serie <b class="bad">*</b><input id="ciSerie" value="${esc(v.ctInfo.serie)}" autocapitalize="characters" placeholder="Como viene en la placa"></label>
      <div class="row"><label>Modelo <b class="bad">*</b><input id="ciModelo" value="${esc(v.ctInfo.modelo)}" autocapitalize="characters" placeholder="Ej. FS3001CH15"></label>
      <label>Potencia <b class="bad">*</b><input id="ciPot" value="${esc(v.ctInfo.potencia)}" autocapitalize="characters" placeholder="Ej. 3275KW"></label></div>
      <small class="hint">Cópialos de la placa del inversor. Se guardan para este CT y se usan en los siguientes mantenimientos.</small>
    </details>
    <div class="tabs">${fs.map(k => { const n = faltF(k); return `<button class="${k === f ? 'on' : ''}" data-f="${k}">${FORMATOS[k].corto}${n ? `<i>${n}</i>` : '<i class="z">✓</i>'}</button>`; }).join('')}</div>
    <h3 class="sec">${esc(F.titulo)}</h3>
    <div class="card">
      <h4>Check list</h4>
      ${F.checklist.map((it, i) => `<div class="chk"><p>${esc(it.t)}</p>
        <div class="okno" data-i="${i}"><button class="${v.status[f][i] === 'OK' ? 'on ok' : ''}" data-s="OK">OK</button><button class="${v.status[f][i] === 'NO OK' ? 'on no' : ''}" data-s="NO OK">NO OK</button></div></div>`).join('')}
    </div>
    <h4 class="sec">Fotos</h4>
    <div class="fotos">
      ${fotosF.map(ph => `<div class="foto ${v.fotos[ph.n] ? 'has' : ''} ${ph.opt ? 'opt' : ''}" id="${phId(ph.n)}">
        <div class="thumb" data-n="${ph.n}">${v.fotos[ph.n] ? '<img alt="">' : `<span>${ph.n}</span>`}</div>
        <div class="fi"><b>${ph.n}. ${esc(ph.d)}</b><small>${esc(ph.h)}</small>${ph.opt ? '<em>Si aplica</em>' : ''}
          ${F.correcciones[ph.n] ? `<input class="corr" data-n="${ph.n}" placeholder="Comentario de la corrección" value="${esc(v.coment['corr' + ph.n] || '')}">` : ''}
          <div class="fb"><button class="btn sm pri" data-cam="${ph.n}">${v.fotos[ph.n] ? 'Repetir' : '📷 Tomar'}</button>
          ${v.fotos[ph.n] ? `<button class="btn sm ghost" data-del="${ph.n}">Quitar</button>` : ''}</div></div>
      </div>${F.comentarios.filter(c => c.after === ph.n).map(c => `<div class="card coment"><label>💬 Comentarios · ${esc(c.t)}<textarea data-c="${f}|${c.cell}" rows="2" placeholder="${esc(F.vacio || 'Sin comentarios')}">${esc(v.coment[f + '|' + c.cell] || '')}</textarea></label></div>`).join('')}`).join('')}
    </div>
    <div class="card">
      <h4>Notas finales del formato</h4>
      ${F.comentarios.filter(c => !c.after).map(c => `<label>${esc(c.t)}<textarea data-c="${f}|${c.cell}" rows="2" placeholder="${esc(F.vacio || 'Sin comentarios')}">${esc(v.coment[f + '|' + c.cell] || '')}</textarea></label>`).join('')}
      <label>Tiempo del formato (min) <b class="bad">*obligatorio</b><input type="number" min="1" inputmode="numeric" id="tiempo" value="${esc(v.tiempo[f] || '')}" placeholder="Ej. 90"></label>
    </div>
    <button class="btn pri big" id="btnCerrar">Terminar y generar documentos</button>
    ${esAdmin() || v.estado !== 'TERMINADO' ? '<button class="btn ghost" id="btnBorrar">Borrar esta visita del celular</button>' : ''}
  </main>
  <input type="file" accept="image/*" capture="environment" id="inCam" hidden>
`;
  pintaSync();
  // miniaturas
  for (const ph of fotosF) if (v.fotos[ph.n]) DB.get('fotos', fotoKey(v.id, ph.n)).then(b => { const im = $(`#${phId(ph.n)} img`); if (b && im) { im.src = URL.createObjectURL(b); im.onload = () => URL.revokeObjectURL(im.src); } });

  app().querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.fmtActivo = b.dataset.f; vistaVisita(); window.scrollTo(0, 0); });
  app().querySelectorAll('.okno').forEach(g => g.querySelectorAll('button').forEach(b => b.onclick = async () => {
    v.status[f][Number(g.dataset.i)] = b.dataset.s;
    v.statusHora = v.statusHora || {}; v.statusHora[f] = v.statusHora[f] || []; v.statusHora[f][Number(g.dataset.i)] = ahoraStr();
    g.querySelectorAll('button').forEach(x => x.className = '');
    b.className = 'on ' + (b.dataset.s === 'OK' ? 'ok' : 'no');
    await guardaVisita(); sincVisita(v);
    if (b.dataset.s === 'NO OK') toast('Anota el defecto en Comentarios y, si se corrige, toma foto de CORRECCIÓN');
  }));
  app().querySelectorAll('textarea[data-c]').forEach(t => t.onchange = async () => { v.coment[t.dataset.c] = t.value.trim(); await guardaVisita(); sincVisita(v); });
  app().querySelectorAll('input.corr').forEach(t => t.onchange = async () => { v.coment['corr' + t.dataset.n] = t.value.trim(); await guardaVisita(); });
  $('#tiempo').onchange = async e => { v.tiempo[f] = e.target.value; await guardaVisita(); };
  const ci = async () => {
    const lim = id => $(id).value.trim().toUpperCase().replace(/\./g, '');
    v.ctInfo = Object.assign({}, v.ctInfo, { serie: lim('#ciSerie'), modelo: lim('#ciModelo'), potencia: lim('#ciPot').replace(/\s+/g, '') });
    await guardaVisita(); await guardaCT(v.planta, v.ct, v.ctInfo);
  };
  ['#ciSerie', '#ciModelo', '#ciPot'].forEach(x => $(x).onchange = ci);

  let destino = null;
  const tomar = async (inp, file) => {
    if (!file) return;
    // Solo fotos tomadas en el momento: se rechaza cualquier imagen creada hace más de 3 minutos (galería)
    const edadMin = (Date.now() - (file.lastModified || 0)) / 60000;
    if (edadMin > 3 || edadMin < -5) {
      inp.value = '';
      return confirmar('Solo se aceptan fotos tomadas en este momento con la cámara. No se pueden adjuntar fotos de la galería.', 'Entendido', true).then(() => { });
    }
    cargando('Guardando foto…');
    try {
      const ph = FOTOS.find(x => x.n === destino);
      const blob = await procesarFoto(file, `${CONFIG.PLANTAS[v.planta].nombre} ${ctLabel(v.ct)} · IMG ${ph.n} ${ph.d} · ${ahoraStr()}`);
      await DB.put('fotos', blob, fotoKey(v.id, destino));
      v.fotos[destino] = ahoraStr(); await guardaVisita(); sincVisita(v);
      const y = window.scrollY; await vistaVisita(); window.scrollTo(0, y);
      // salta a la siguiente faltante
      const sig = fotosF.find(x => !x.opt && !v.fotos[x.n]);
      toast(sig ? `Foto ${ph.n} guardada · sigue la ${sig.n}` : `Foto ${ph.n} guardada · formato completo ✓`);
    } catch (e) { console.error(e); toast('No se pudo leer la foto'); }
    cargando(false); inp.value = '';
  };
  $('#inCam').onchange = e => tomar(e.target, e.target.files[0]);
  app().querySelectorAll('[data-cam]').forEach(b => b.onclick = () => { destino = Number(b.dataset.cam); $('#inCam').click(); });
  app().querySelectorAll('.thumb').forEach(b => b.onclick = () => { const n = Number(b.dataset.n); if (v.fotos[n]) verFoto(n); else { destino = n; $('#inCam').click(); } });
  app().querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const n = Number(b.dataset.del); if (!(await confirmar(`¿Quitar la foto ${n}?`, 'Quitar'))) return;
    await DB.del('fotos', fotoKey(v.id, n)); delete v.fotos[n]; await guardaVisita(); sincVisita(v);
    const y = window.scrollY; await vistaVisita(); window.scrollTo(0, y);
  });
  $('#btnCerrar').onclick = vistaCierre;
  if ($('#btnBorrar')) $('#btnBorrar').onclick = async () => {
    if (!(await confirmar(`Se borrarán de este celular las fotos y datos de ${ctLabel(v.ct)} (${v.periodo}-${v.anio}). Si ya generaste y guardaste los documentos, no se pierden. ¿Borrar?`, 'Borrar'))) return;
    for (const ph of fotosDeVisita(v)) await DB.del('fotos', fotoKey(v.id, ph.n));
    await DB.del('visitas', v.id); toast('Visita borrada del celular'); vistaInicio();
  };
}
async function verFoto(n) {
  const b = await DB.get('fotos', fotoKey(S.visita.id, n)); if (!b) return;
  const d = document.createElement('div'); d.className = 'viewer';
  const u = URL.createObjectURL(b);
  d.innerHTML = `<img src="${u}" alt=""><button class="btn">Cerrar</button>`;
  d.onclick = () => { URL.revokeObjectURL(u); d.remove(); };
  document.body.appendChild(d);
}

// ---------- Procesar foto (redimensionar + sello) ----------
function cargaImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
async function procesarFoto(file, sello) {
  const u = URL.createObjectURL(file);
  try {
    const img = await cargaImg(u);
    const k = Math.min(1, CONFIG.FOTO_MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
    if (CONFIG.SELLO_FOTO) {
      const fs = Math.max(14, Math.round(w / 55));
      g.font = `bold ${fs}px sans-serif`;
      const bh = fs * 1.8;
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, h - bh, w, bh);
      g.fillStyle = '#fff'; g.textBaseline = 'middle';
      let t = sello; while (g.measureText(t).width > w - fs && t.length > 10) t = t.slice(0, -2);
      g.fillText(t, fs * 0.5, h - bh / 2);
    }
    return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
  } finally { URL.revokeObjectURL(u); }
}
async function reescalar(blob, maxPx, q = 0.8) {
  const u = URL.createObjectURL(blob);
  try {
    const img = await cargaImg(u);
    const k = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    const out = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    return { blob: out, w, h, dataURL: null, canvas: c };
  } finally { URL.revokeObjectURL(u); }
}

// ---------- Cierre: validación, firma y generación ----------
function validar(v) {
  const err = [];
  for (const f of TIPOS[v.tipo].formatos) {
    const falt = FOTOS.filter(p => p.f === f && !p.opt && !v.fotos[p.n]);
    if (falt.length) err.push(`${FORMATOS[f].corto}: faltan fotos ${falt.map(p => p.n).join(', ')}`);
    if (!(Number(v.tiempo[f]) > 0)) err.push(`${FORMATOS[f].corto}: falta capturar el tiempo (minutos)`);
    const sinResp = v.status[f].map((s, i) => s ? -1 : i + 1).filter(i => i > 0);
    if (sinResp.length) err.push(`${FORMATOS[f].corto}: falta marcar OK / NO OK en el punto ${sinResp.join(', ')}`);
    const nok = v.status[f].map((s, i) => s === 'NO OK' ? i : -1).filter(i => i >= 0);
    if (nok.length && !FORMATOS[f].comentarios.some(c => (v.coment[f + '|' + c.cell] || '').trim()))
      err.push(`${FORMATOS[f].corto}: hay NO OK sin comentario`);
  }
  if (!v.ctInfo.serie) err.push('Falta el número de serie del inversor');
  if (!v.ctInfo.modelo) err.push('Falta el modelo del inversor');
  if (!v.ctInfo.potencia) err.push('Falta la potencia del inversor');
  return err;
}
async function vistaCierre() {
  const v = S.visita; const err = validar(v);
  app().innerHTML = header(`Terminar ${ctLabel(v.ct)}`, 'vistaVisita()') + `
  <main>
    ${err.length ? `<div class="card warn"><h4>Falta completar</h4><ul>${err.map(e => `<li>${esc(e)}</li>`).join('')}</ul>
      <small>No se pueden generar los documentos hasta completar lo obligatorio.</small></div>` : `<div class="card okc"><h4>✓ Todo completo</h4><small>Fotos y check list listos.</small></div>`}
    <div class="card">
      <h4>Datos del reporte</h4>
      <label>Técnico (PDF y control)<input id="cTec" value="${esc(v.tecnico)}" autocapitalize="characters"></label>
      <label>Fecha<input id="cFecha" value="${esc(v.fecha || hoyStr())}"></label>
      <h4>Firma del técnico</h4>
      ${getFirma() ? `<img class="firmaimg" src="${getFirma()}" alt="Firma">` : '<p class="bad">Sin firma registrada</p>'}
      <small class="hint">Se usa la firma registrada de ${esc(S.user.nombre)} (solo en el PDF). Para cambiarla: Inicio › Mi firma.</small>
    </div>
    <button class="btn pri big" id="btnGen" ${err.length ? 'disabled' : ''}>Generar reporte (ZIP)</button>
    <div id="salida"></div>
  </main>`;
  pintaSync();
  $('#btnGen').onclick = async () => {
    v.tecnico = $('#cTec').value.trim().toUpperCase(); v.fecha = $('#cFecha').value.trim();
    v.firma = getFirma();
    await guardaVisita();
    await generarTodo(v);
  };
}

// ============================ Guardado en Google Drive ============================
// Cada archivo del reporte se sube por separado (más seguro con poca señal) a:
// Mtto A Inversores Solem / SOLEM 1 / 2026 / Semestral S2-2026 / CT05 / (Excel, PDF, FOTOS/)
const Drive = {
  cola() { try { return JSON.parse(LS.getItem('subidas') || '[]'); } catch (e) { return []; } },
  setCola(c) { LS.setItem('subidas', JSON.stringify(c)); },
  rutaBase: v => [CONFIG.PLANTAS[v.planta].nombre, String(v.anio), `${TIPOS[v.tipo].nombre} ${v.periodo}-${v.anio}`, ctLabel(v.ct)],
  async encolar(v, archivos) {
    // quita pendientes viejos de la misma visita (si se regenera)
    const viejos = Drive.cola().filter(u => u.startsWith(v.id + '|'));
    for (const u of viejos) await DB.del('kv', 'up|' + u);
    const c = Drive.cola().filter(u => !u.startsWith(v.id + '|'));
    let i = 0;
    for (const a of archivos) {
      const uid = `${v.id}|${Date.now()}|${i++}`;
      await DB.put('kv', { vid: v.id, ruta: a.ruta, nombre: a.nombre, mime: a.mime, blob: a.blob }, 'up|' + uid);
      c.push(uid);
    }
    Drive.setCola(c);
    v.drive = { total: archivos.length, hechos: 0, estado: 'PENDIENTE', url: v.drive && v.drive.url || '' };
    await DB.put('visitas', v);
  },
  aB64: blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = rej; fr.readAsDataURL(blob); }),
  async procesar() {
    if (!Sync.online() || Drive._busy) return;
    Drive._busy = true;
    try {
      let c = Drive.cola();
      while (c.length && Sync.online()) {
        const uid = c[0]; const it = await DB.get('kv', 'up|' + uid);
        if (it) {
          const b64 = await Drive.aB64(it.blob);
          const r = await fetch(CONFIG.SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'archivo', data: { ruta: it.ruta, nombre: it.nombre, mime: it.mime, b64 } }) });
          const j = await r.json(); if (!j.ok) throw new Error(j.error || 'error Drive');
          const v = await DB.get('visitas', it.vid);
          if (v && v.drive) {
            v.drive.hechos = Math.min(v.drive.total, (v.drive.hechos || 0) + 1);
            if (j.carpetaCT) v.drive.url = j.carpetaCT;
            v.drive.estado = v.drive.hechos >= v.drive.total ? 'GUARDADO' : 'SUBIENDO';
            if (v.drive.estado === 'GUARDADO') v.drive.fecha = ahoraStr();
            await DB.put('visitas', v);
            if (S.visita && S.visita.id === v.id) S.visita.drive = v.drive;
          }
          await DB.del('kv', 'up|' + uid);
        }
        c = Drive.cola(); c.shift(); Drive.setCola(c);
        LS.setItem('ultimaSync', String(Date.now()));
        pintaDrive(); pintaSync();
      }
    } catch (e) { console.warn('drive', e); }
    Drive._busy = false; pintaDrive(); pintaSync();
  }
};
function textoDrive(d) {
  if (!CONFIG.SCRIPT_URL) return { t: 'Para guardar en Drive, conecta la app a Google Sheets (SCRIPT_URL).', c: 'off' };
  if (!d) return null;
  if (d.estado === 'GUARDADO') return { t: `☁️ Guardado en Drive · ${d.fecha || ''}`, c: 'ok', url: d.url };
  const pend = `${d.hechos || 0}/${d.total} archivos`;
  if (navigator.onLine && !redPermitida()) return { t: tipoRed() ? `☁️ Drive pendiente (${pend}) · se sube al conectarte a Wi-Fi` : `☁️ Drive pendiente (${pend}) · con Wi-Fi, toca el indicador de arriba para subir`, c: 'off' };
  return navigator.onLine ? { t: `☁️ Subiendo a Drive… ${pend}`, c: 'pend', url: d.url } : { t: `☁️ Drive pendiente (${pend}) · se sube al tener internet`, c: 'off' };
}
function pintaDrive() {
  const el = $('#driveState'); if (!el || !S.visita) return;
  const x = textoDrive(S.visita.drive); if (!x) { el.innerHTML = ''; return; }
  el.className = 'drive ' + x.c;
  el.innerHTML = esc(x.t) + (x.url && /^https:\/\//.test(x.url) ? ` · <a href="${esc(x.url)}" target="_blank" rel="noopener">Abrir carpeta</a>` : '');
}
window.addEventListener('online', () => Drive.procesar());
setInterval(() => Drive.procesar(), 60000);

// ============================ Generación de documentos ============================
const nomBase = v => `${CONFIG.PLANTAS[v.planta].nombre.replace(/\s+/g, '')}_${ctLabel(v.ct)}_${v.tipo}_${v.periodo}-${v.anio}`;
let _salida = [];
async function generarTodo(v) {
  _salida = [];
  try {
    const zipAll = new JSZip(); const carpeta = zipAll.folder(nomBase(v));
    const fs = TIPOS[v.tipo].formatos;
    for (const f of fs) {
      cargando(`Generando Excel ${FORMATOS[f].corto}…`);
      const b = await excelPE(f, v);
      const nom = `${FORMATOS[f].archivo}_${nomBase(v).replace('_' + v.tipo + '_' + v.periodo, '_' + (FORMATOS[f].periodo === 'S' ? v.periodoS : v.periodoQ))}.xlsm`;
      carpeta.file(nom, b); _salida.push({ nom, blob: b });
    }
    cargando('Generando PDF…');
    const pdf = await pdfReporte(v);
    const pnom = `Reporte_MttoA_${nomBase(v)}.pdf`;
    carpeta.file(pnom, pdf); _salida.push({ nom: pnom, blob: pdf });
    cargando('Empacando fotos…');
    const zf = new JSZip(); const ff = carpeta.folder('FOTOS');
    for (const ph of fotosDeVisita(v)) {
      const b = await DB.get('fotos', fotoKey(v.id, ph.n)); if (!b) continue;
      const nm = `IMG${nomFoto(ph.n)}_${limpiaNombre(ph.d)}.jpg`;
      ff.file(nm, b); zf.file(nm, b);
    }
    const paraDrive = [];
    const base = Drive.rutaBase(v);
    for (const x of _salida) paraDrive.push({ ruta: base, nombre: x.nom, mime: x.nom.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.ms-excel.sheet.macroEnabled.12', blob: x.blob });
    for (const ph of fotosDeVisita(v)) {
      const b = await DB.get('fotos', fotoKey(v.id, ph.n)); if (!b) continue;
      paraDrive.push({ ruta: base.concat('FOTOS'), nombre: `IMG${nomFoto(ph.n)}_${limpiaNombre(ph.d)}.jpg`, mime: 'image/jpeg', blob: b });
    }
    const zfb = await zf.generateAsync({ type: 'blob' });
    const znom = `Fotos_${nomBase(v)}.zip`; _salida.push({ nom: znom, blob: zfb });
    cargando('Armando paquete completo…');
    const all = await zipAll.generateAsync({ type: 'blob' });
    _salida.unshift({ nom: `${nomBase(v)}.zip`, blob: all, todo: true });
    v.estado = 'TERMINADO'; v.fin = ahoraStr(); await guardaVisita(); sincVisita(v, true);
    if (CONFIG.SCRIPT_URL) { await Drive.encolar(v, paraDrive); S.visita = v; }
    cargando(false);
    pintaSalida();
    Drive.procesar();
  } catch (e) { console.error(e); cargando(false); toast('Error al generar: ' + e.message, 6000); }
}
function pintaSalida() {
  const kb = b => b.size > 1048576 ? (b.size / 1048576).toFixed(1) + ' MB' : Math.round(b.size / 1024) + ' KB';
  const zip = _salida[0];
  $('#salida').innerHTML = `<div class="card okc"><h4>✓ Reporte listo</h4>
    <p class="hint">Todo va en una sola carpeta comprimida: los Excel de PE, el PDF y la carpeta FOTOS.</p>
    <div class="zipbox"><b>📦 ${esc(zip.nom)}</b><small>${kb(zip.blob)}</small></div>
    <div id="driveState" class="drive"></div>
    <button class="btn pri big" data-dl="0">Descargar ZIP</button>
    <details class="sep"><summary>Archivos por separado</summary>
    ${_salida.slice(1).map((s, j) => { const i = j + 1; return `<div class="dl"><div><b>${esc(s.nom)}</b><small>${s.todo ? 'Paquete completo (Excel + PDF + fotos) · ' : ''}${kb(s.blob)}</small></div>
      <div class="fb"><button class="btn sm pri" data-dl="${i}">Descargar</button></div></div>`; }).join('')}
    </details>
    <small class="hint" style="display:block;margin-top:8px">El Excel es el formato original de Power Electronics sin cambios: solo se llenan las celdas azules (PB, serie, periodo, año), OK/NO OK, comentarios, fecha, tiempo y las fotos en su recuadro.</small>
  </div>`;
  $('#salida').querySelectorAll('[data-dl]').forEach(b => b.onclick = () => descargar(_salida[b.dataset.dl]));
  $('#salida').querySelectorAll('[data-sh]').forEach(b => b.onclick = () => compartir(_salida[b.dataset.sh]));
  pintaDrive();
  $('#salida').scrollIntoView({ behavior: 'smooth' });
}
async function descargar(s) {
  if (EN_ARTIFACT) {
    try {
      const dl = await window.claude.use('downloads');
      if (dl) {
        let nom = s.nom, data = s.blob;
        if (/\.xlsm$/i.test(nom)) { const z = new JSZip(); z.file(nom, s.blob); data = await z.generateAsync({ type: 'blob' }); nom = nom.replace(/\.xlsm$/i, '.zip'); }
        await dl.save({ filename: nom, data });
        toast('Archivo guardado'); return;
      }
    } catch (e) { if (e && e.code === 'declined') return; console.warn(e); toast('No se pudo descargar aquí'); return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(s.blob); a.download = s.nom;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
async function compartir(s) {
  const file = new File([s.blob], s.nom, { type: s.blob.type || 'application/octet-stream' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: s.nom }); } catch (e) { }
  } else descargar(s);
}

// ---------- Excel PE (edita la plantilla original, conserva macros) ----------
const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function colNum(ref) { const m = ref.match(/^([A-Z]+)/)[1]; let n = 0; for (const ch of m) n = n * 26 + ch.charCodeAt(0) - 64; return n; }
function setCell(xml, ref, val) {
  const rn = Number(ref.match(/\d+/)[0]);
  const isNum = typeof val === 'number';
  const build = s => {
    const st = s ? ` s="${s}"` : '';
    if (val === '' || val == null) return `<c r="${ref}"${st}/>`;
    if (isNum) return `<c r="${ref}"${st}><v>${val}</v></c>`;
    return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(val)}</t></is></c>`;
  };
  const reCell = new RegExp(`<c r="${ref}"(?:\\s[^>]*?)?(?:/>|>[\\s\\S]*?</c>)`);
  const m = xml.match(reCell);
  if (m) { const s = (m[0].match(/\ss="(\d+)"/) || [])[1]; return xml.replace(reCell, build(s)); }
  // la celda no existe: insertarla en su fila
  const reRow = new RegExp(`<row r="${rn}"[^>]*?(/>|>)`);
  const mr = xml.match(reRow);
  if (!mr) {
    // crear fila nueva en orden
    const rows = [...xml.matchAll(/<row r="(\d+)"/g)];
    const sig = rows.find(x => Number(x[1]) > rn);
    const nueva = `<row r="${rn}">${build()}</row>`;
    if (sig) return xml.slice(0, sig.index) + nueva + xml.slice(sig.index);
    return xml.replace('</sheetData>', nueva + '</sheetData>');
  }
  if (mr[1] === '/>') return xml.replace(mr[0], mr[0].slice(0, -2) + '>' + build() + '</row>');
  const ini = mr.index + mr[0].length; const fin = xml.indexOf('</row>', ini);
  const cuerpo = xml.slice(ini, fin); const cn = colNum(ref);
  const celdas = [...cuerpo.matchAll(/<c r="([A-Z]+)\d+"/g)];
  const despues = celdas.find(c => colNum(c[1]) > cn);
  const pos = despues ? ini + despues.index : fin;
  return xml.slice(0, pos) + build() + xml.slice(pos);
}
function absACelda(v, E) { let i = 0; while (i < E.length - 2 && E[i + 1] <= v) i++; return [i, Math.max(0, Math.round(v - E[i]))]; }
function anclaFoto(G, rect, w, h, rid, id, nombre) {
  let [x, y, fw, fh] = rect;
  const ix = fw * 0.05, iy = fh * 0.07; x += ix; y += iy; fw -= 2 * ix; fh -= 2 * iy;
  const k = Math.min(fw / w, fh / h); const pw = Math.round(w * k), phh = Math.round(h * k);
  const px = Math.round(x + (fw - pw) / 2), py = Math.round(y + (fh - phh) / 2);
  const [c0, co0] = absACelda(px, G.colE), [r0, ro0] = absACelda(py, G.rowE);
  const [c1, co1] = absACelda(px + pw, G.colE), [r1, ro1] = absACelda(py + phh, G.rowE);
  return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${c0}</xdr:col><xdr:colOff>${co0}</xdr:colOff><xdr:row>${r0}</xdr:row><xdr:rowOff>${ro0}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${c1}</xdr:col><xdr:colOff>${co1}</xdr:colOff><xdr:row>${r1}</xdr:row><xdr:rowOff>${ro1}</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="${xmlEsc(nombre)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="${px}" y="${py}"/><a:ext cx="${pw}" cy="${phh}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>`;
}
// Recorta el espacio en blanco de la firma y la centra con la proporción del recuadro de firma de la plantilla
async function firmaAjustada(dataURL, drw, G) {
  const m = drw.match(/<xdr:twoCellAnchor[^>]*>(?:(?!<\/xdr:twoCellAnchor>)[\s\S])*?name="Picture \d+"[\s\S]*?<\/xdr:twoCellAnchor>/);
  let ar = 2.5;
  if (m) {
    const fr = m[0].match(/<xdr:from><xdr:col>(\d+)<\/xdr:col><xdr:colOff>(-?\d+)<\/xdr:colOff><xdr:row>(\d+)<\/xdr:row><xdr:rowOff>(-?\d+)/);
    const to = m[0].match(/<xdr:to><xdr:col>(\d+)<\/xdr:col><xdr:colOff>(-?\d+)<\/xdr:colOff><xdr:row>(\d+)<\/xdr:row><xdr:rowOff>(-?\d+)/);
    if (fr && to) {
      const w = (G.colE[+to[1]] + +to[2]) - (G.colE[+fr[1]] + +fr[2]);
      const h = (G.rowE[+to[3]] + +to[4]) - (G.rowE[+fr[3]] + +fr[4]);
      if (w > 0 && h > 0) ar = w / h;
    }
  }
  const im = await cargaImg(dataURL);
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return dataURL;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  let W = bw * 1.1, Hh = bh * 1.15;
  if (W / Hh > ar) Hh = W / ar; else W = Hh * ar;
  const o = document.createElement('canvas'); o.width = Math.round(W); o.height = Math.round(Hh);
  o.getContext('2d').drawImage(c, x0, y0, bw, bh, Math.round((W - bw) / 2), Math.round((Hh - bh) / 2), bw, bh);
  return o.toDataURL('image/png');
}
async function excelPE(f, v) {
  const F = FORMATOS[f]; const G = GEOM[f];
  let buf;
  if (typeof PLANTILLAS_B64 !== 'undefined' && PLANTILLAS_B64[G.file]) {
    const bin = atob(PLANTILLAS_B64[G.file]); const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    buf = u8.buffer;
  } else buf = await (await fetch('plantillas/' + G.file)).arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  let sh = await zip.file('xl/worksheets/sheet1.xml').async('string');
  const pl = CONFIG.PLANTAS[v.planta].nombre;
  // Encabezado
  // Corrección del correo (celda E-mail J16): en las plantillas 6M la fórmula buscaba en otro archivo
  // ([1]AUX de un OneDrive ajeno) y marcaba error. Se apunta a la hoja AUX del mismo archivo, igual que en las 3M.
  if (sh.includes('[1]AUX!')) {
    sh = sh.split('[1]AUX!').join('AUX!');
    let wbx = await zip.file('xl/workbook.xml').async('string');
    wbx = wbx.replace(/<externalReferences>[\s\S]*?<\/externalReferences>/, '');
    zip.file('xl/workbook.xml', wbx, { createFolders: false });
    let wr = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    wr = wr.replace(/<Relationship[^>]*relationships\/externalLink"[^>]*\/>/g, '');
    zip.file('xl/_rels/workbook.xml.rels', wr, { createFolders: false });
    let ct = await zip.file('[Content_Types].xml').async('string');
    ct = ct.replace(/<Override[^>]*externalLink[^>]*\/>/g, '');
    zip.file('[Content_Types].xml', ct, { createFolders: false });
    zip.remove('xl/externalLinks/externalLink1.xml'); zip.remove('xl/externalLinks/_rels/externalLink1.xml.rels');
    zip.remove('xl/externalLinks/_rels'); zip.remove('xl/externalLinks');
  }
  // Solo las celdas azules que PE pide llenar (planta/PB, serie, periodo, año)
  sh = setCell(sh, 'J11', v.ctInfo.potencia || '');   // POWER / POTENCIA
  sh = setCell(sh, 'J12', v.ctInfo.modelo || '');     // MODEL / MODELO
  sh = setCell(sh, 'J13', `${pl} (PB ${pad2(v.ct)})`);
  sh = setCell(sh, 'J15', v.ctInfo.serie || '');
  sh = setCell(sh, 'R5', F.periodo === 'S' ? v.periodoS : v.periodoQ);
  sh = setCell(sh, 'R6', Number(v.anio));
  // Check list
  F.checklist.forEach((it, i) => { if (v.status[f][i]) sh = setCell(sh, it.cell, v.status[f][i]); });
  for (const ex of F.extraStatus) if (v.status[f][ex.item]) sh = setCell(sh, ex.cell, v.status[f][ex.item]);
  // Comentarios
  for (const c of F.comentarios) {
    const t = (v.coment[f + '|' + c.cell] || '').trim();
    sh = setCell(sh, c.cell, t ? t.toUpperCase().replace(/\./g, '') : F.vacio);
  }
  for (const [n, cell] of Object.entries(F.correcciones)) {
    const t = (v.coment['corr' + n] || '').trim(); if (t) sh = setCell(sh, cell, t.toUpperCase().replace(/\./g, ''));
  }
  // Técnico (nombre en el recuadro TECHNICIAN/TÉCNICO), fecha y tiempo
  sh = setCell(sh, F.firma.tecnico, v.tecnico);
  sh = setCell(sh, F.firma.fecha, v.fecha);
  if (v.tiempo[f]) sh = setCell(sh, F.firma.tiempo, Number(v.tiempo[f]) || v.tiempo[f]);

  // Fotos
  let drw = await zip.file('xl/drawings/drawing1.xml').async('string');
  let rels = await zip.file('xl/drawings/_rels/drawing1.xml.rels').async('string');
  let anclas = ''; let nuevasRels = ''; let id = 5000;
  for (const [nStr, fr] of Object.entries(G.frames)) {
    const base = Number(nStr);
    // fotos que van en este recuadro: la foto normal, o sus partes (45.1, 45.2, 45.3 / 62.1, 62.2)
    const partes = FOTOS.filter(p => p.f === f && Math.floor(p.n) === base);
    const k = partes.length || 1;
    for (let j = 0; j < partes.length; j++) {
      const n = partes[j].n;
      const blob = v.fotos[n] ? await DB.get('fotos', fotoKey(v.id, n)) : null;
      if (!blob) continue;
      // si son varias, el recuadro se divide en partes iguales lado a lado
      const [x, y, w, h] = fr.r; const gap = k > 1 ? w * 0.015 : 0; const cw = (w - gap * (k - 1)) / k;
      const rect = [Math.round(x + j * (cw + gap)), y, Math.round(cw), h];
      const r = await reescalar(blob, 1280, 0.8);
      const tag = String(n).replace('.', '_');
      const rid = 'rIdFoto' + tag; const path = `xl/media/foto${tag}.jpeg`;
      zip.file(path, await r.blob.arrayBuffer(), { createFolders: false });
      nuevasRels += `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/foto${tag}.jpeg"/>`;
      anclas += anclaFoto(G, rect, r.w, r.h, rid, id++, 'Foto ' + n);
    }
  }
  // Firma: la imagen de firma de la plantilla se reemplaza por la firma registrada del técnico
  let firma = v.firma || getFirma();
  if (firma) {
    try { firma = await firmaAjustada(firma, drw, G); } catch (e) { console.warn(e); }
    drw = drw.replace(/<xdr:twoCellAnchor[^>]*>(?:(?!<\/xdr:twoCellAnchor>)[\s\S])*?name="Picture \d+"[\s\S]*?<\/xdr:twoCellAnchor>/,
      m => m.replace(/r:embed="[^"]+"/, 'r:embed="rIdFirma"'));
    zip.file('xl/media/firma_tecnico.png', firma.split(',')[1], { base64: true, createFolders: false });
    nuevasRels += `<Relationship Id="rIdFirma" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/firma_tecnico.png"/>`;
  }
  drw = drw.replace('</xdr:wsDr>', anclas + '</xdr:wsDr>');
  rels = rels.replace('</Relationships>', nuevasRels + '</Relationships>');
  zip.file('xl/worksheets/sheet1.xml', sh, { createFolders: false });
  zip.file('xl/drawings/drawing1.xml', drw, { createFolders: false });
  zip.file('xl/drawings/_rels/drawing1.xml.rels', rels, { createFolders: false });
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.ms-excel.sheet.macroEnabled.12' });
}

// ---------- PDF ----------
async function pdfReporte(v) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 12; const pl = CONFIG.PLANTAS[v.planta].nombre;
  const azul = [176, 30, 47];   // rojo Grupo Ortiz
  let logo = null;
  try { const lb = await (await fetch('icons/logo-grupo-ortiz.png')).blob(); logo = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(lb); }); } catch (e) { }
  const pie = () => {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120);
      doc.text(`${pl} · ${ctLabel(v.ct)} · Mtto tipo A ${TIPOS[v.tipo].nombre} ${v.periodo}-${v.anio}`, M, 290);
      doc.text(`Página ${i} de ${n}`, W - M, 290, { align: 'right' });
    }
  };
  const cab = t => {
    if (logo) doc.addImage(logo, 'PNG', M, 4, 44, 10);
    doc.setTextColor(29, 29, 27); doc.setFontSize(12); doc.setFont('helvetica', 'bold');
    doc.text('MANTENIMIENTO TIPO A · ' + TIPOS[v.tipo].nombre.toUpperCase(), W - M, 8, { align: 'right' });
    doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(90);
    doc.text(`${pl} · ${ctLabel(v.ct)} · Serie ${v.ctInfo.serie || '-'} · ${t}`, W - M, 14, { align: 'right' });
    doc.setFillColor(...azul); doc.rect(0, 17.5, W, 1.2, 'F');
    doc.setTextColor(0);
  };
  // Portada
  cab('Resumen');
  let y = 28;
  doc.setFontSize(10);
  const datos = [['Planta', pl], ['CT', ctLabel(v.ct)], ['Modelo', v.ctInfo.modelo], ['Potencia', v.ctInfo.potencia], ['N.º de serie', v.ctInfo.serie],
  ['Tipo', `${TIPOS[v.tipo].nombre} (${TIPOS[v.tipo].formatos.map(f => FORMATOS[f].corto).join(' + ')})`], ['Periodo', `${v.periodo}-${v.anio}`],
  ['Técnico', v.tecnico], ['Fecha', v.fecha], ['Inicio / fin', `${v.inicio} / ${v.fin || ahoraStr()}`]];
  for (const [k, val] of datos) { doc.setFont('helvetica', 'bold'); doc.text(k, M, y); doc.setFont('helvetica', 'normal'); doc.text(String(val || '-'), M + 35, y); y += 6; }
  y += 4;
  const salto = need => { if (y + need > 280) { doc.addPage(); cab('Check list'); y = 26; } };
  for (const f of TIPOS[v.tipo].formatos) {
    const F = FORMATOS[f];
    salto(14);
    doc.setFillColor(238, 238, 238); doc.rect(M, y - 4.5, W - 2 * M, 7, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(F.titulo, M + 2, y);
    if (v.tiempo[f]) doc.text(`Tiempo: ${v.tiempo[f]} min`, W - M - 2, y, { align: 'right' });
    y += 7; doc.setFontSize(9);
    F.checklist.forEach((it, i) => {
      const lines = doc.splitTextToSize(it.t, W - 2 * M - 28); salto(lines.length * 4.2 + 2);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(0); doc.text(lines, M + 2, y);
      const st = v.status[f][i]; doc.setFont('helvetica', 'bold');
      doc.setTextColor(...(st === 'OK' ? [20, 130, 60] : [200, 30, 30])); doc.text(st || '-', W - M - 2, y, { align: 'right' });
      doc.setTextColor(0); y += lines.length * 4.2 + 2;
    });
    const cs = F.comentarios.map(c => [c.t, (v.coment[f + '|' + c.cell] || '').trim()]).filter(c => c[1]);
    for (const [k, t] of cs) {
      const lines = doc.splitTextToSize(`${k}: ${t}`, W - 2 * M - 4); salto(lines.length * 4.2 + 2);
      doc.setFont('helvetica', 'italic'); doc.text(lines, M + 2, y); y += lines.length * 4.2 + 2;
    }
    y += 4;
  }
  if (v.firma) {
    salto(40); doc.setFont('helvetica', 'bold'); doc.text('Firma del técnico', M, y); y += 2;
    doc.addImage(v.firma, 'PNG', M, y, 60, 25); y += 27; doc.setFont('helvetica', 'normal'); doc.text(v.tecnico, M, y); y += 6;
  }
  // Fotos 2x2 por página
  const fotos = fotosDeVisita(v).filter(p => v.fotos[p.n]);
  const cw = (W - 2 * M - 6) / 2, chh = 112; let k = 0;
  for (const ph of fotos) {
    if (k % 4 === 0) { doc.addPage(); cab('Reporte fotográfico'); }
    const col = k % 2, row = Math.floor((k % 4) / 2);
    const x0 = M + col * (cw + 6), y0 = 24 + row * (chh + 8);
    const blob = await DB.get('fotos', fotoKey(v.id, ph.n));
    const r = await reescalar(blob, 1000, 0.75);
    const durl = r.canvas.toDataURL('image/jpeg', 0.75);
    doc.setDrawColor(200); doc.rect(x0, y0, cw, chh);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...azul);
    doc.text(doc.splitTextToSize(`${ph.n}. ${ph.d}`, cw - 4), x0 + 2, y0 + 5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(90);
    doc.text(doc.splitTextToSize(`${ph.h} · ${FORMATOS[ph.f].corto}`, cw - 4), x0 + 2, y0 + 13);
    const aw = cw - 4, ah = chh - 22; const s = Math.min(aw / r.w, ah / r.h);
    const iw = r.w * s, ih = r.h * s;
    doc.addImage(durl, 'JPEG', x0 + 2 + (aw - iw) / 2, y0 + 19 + (ah - ih) / 2, iw, ih);
    const corr = v.coment['corr' + ph.n];
    if (corr) { doc.setTextColor(0); doc.text(doc.splitTextToSize(corr, cw - 4), x0 + 2, y0 + chh - 2); }
    k++;
  }
  doc.setTextColor(0);
  pie();
  return doc.output('blob');
}

// ============================ Arranque ============================
(async function () {
  await DB.open();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); } catch (e) { }
  try { if (!EN_ARTIFACT && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { }); } catch (e) { }
  Sync.vaciar(); Drive.procesar();
  if (S.user) vistaInicio(); else vistaLogin();
})();
