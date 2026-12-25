{
const {Pos, START, VAL, name, sq, uci} = Chess;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const KO = ['', '폰', '나이트', '비숍', '룩', '퀸', '킹'];
// 받침에 맞는 조사: jo('룩', '을를') → '룩을'
const jo = (w, p) => { const c = w.charCodeAt(w.length - 1) - 0xAC00; const has = c >= 0 && c < 11172 ? c % 28 > 0 : /[013678]$/.test(w); return w + p[has ? 0 : 1]; };
const kd = (p, s) => KO[Math.abs(p.b[s])];
const col = t => t > 0 ? '백' : '흑';
const wait = ms => new Promise(r => setTimeout(r, ms));
const LES = {}; for (const l of LESSONS) LES[l.id] = l;
let PZ = null, BY = {}; // 문제 자료

// ── 저장 ── 기기 저장소에 먼저 쓴다. 로그인한 사람은 계정 저장소에도 쓴다.
const KEY = 'chess3steps';
const blank = n => ({name: n, t: 0, open: 0, coach: 3, lvl: 1, les: {}, rev: [], ask: [], games: [], days: {}, win: {}, run: {}, game: null, task: null});
let D = {cur: 'p1', snd: 1, tts: 2, p: {p1: blank('첫째'), p2: blank('둘째')}};
try { const x = JSON.parse(localStorage.getItem(KEY)); if (x && x.p) { D = {...D, ...x}; for (const k of ['p1', 'p2']) D.p[k] = {...blank(k === 'p1' ? '첫째' : '둘째'), ...x.p[k]}; } } catch (e) {}
for (const k in D.p) { const p = D.p[k]; if (p.game && p.game.les) { p.task = p.game; p.game = null; } } // 예전 기록: 수업 대국을 옮긴다
const me = () => D.p[D.cur];
let db = null, uid = null; const tim = {}, busy = {};
const local = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {} };
function save(id = D.cur) {
  D.p[id].t = Date.now(); local();
  if (db) { clearTimeout(tim[id]); tim[id] = setTimeout(() => push(id), 1200); }
}
async function push(id) {
  if (busy[id]) { busy[id] = 2; return; }
  busy[id] = 1;
  try { await db.doc(`data/users/${uid}/${id}`).set({json: JSON.stringify(D.p[id]), t: D.p[id].t}); } catch (e) {}
  const again = busy[id] === 2; busy[id] = 0; if (again) push(id);
}
(async () => {
  try {
    if (!window.claude?.use) return;
    const [d, u] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!d || !u) return;
    uid = await u.id(); if (!uid) return;
    let fresh = false;
    for (const id of ['p1', 'p2']) {
      const s = await d.doc(`data/users/${uid}/${id}`).get(), v = s.exists ? s.data() : null;
      if (v && v.t > D.p[id].t) { D.p[id] = {...blank(D.p[id].name), ...JSON.parse(v.json)}; fresh = true; }
      else if (D.p[id].t && !(s.metadata && s.metadata.fromCache) && (!v || v.t < D.p[id].t)) { db = d; push(id); }
    }
    db = d; if (fresh) { local(); route(); }
  } catch (e) {}
})();

// ── 소리 ──
let AC;
function snd(k) {
  if (!D.snd) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume();
    const N = {mv: [[190, .05, .25]], cap: [[150, .05, .3], [95, .09, .3]], ok: [[523, .09, .12], [784, .16, .12]], no: [[196, .12, .14], [147, .2, .14]], win: [[523, .1, .12], [659, .1, .12], [784, .1, .12], [1047, .3, .12]]}[k];
    let t = AC.currentTime + .01;
    for (const [f, d, v] of N) { const o = AC.createOscillator(), g = AC.createGain(); o.type = k === 'mv' || k === 'cap' ? 'triangle' : 'sine'; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + .02); t += d * .85; }
  } catch (e) {}
}

// ── 읽어 주기 ── 브라우저의 한국어 음성을 쓴다. 기기 안에 있는 음성을 먼저 고른다.
const TTS = window.speechSynthesis && window.SpeechSynthesisUtterance ? speechSynthesis : null;
let voice = null, vn = 0, hq = [], ht = 0, uts = [], hs = ['', ''], hf = ''; // hs, hf: 마지막으로 읽은 안내와 답
const voices = () => {
  if (TTS) { const l = TTS.getVoices(), k = l.filter(v => /^ko/i.test(v.lang)); vn = l.length; voice = k.find(v => v.localService) || k[0] || null; }
  document.body.classList.toggle('deaf', !canHear());
};
const canHear = () => !!TTS && (!!voice || !vn);
voices(); if (TTS && TTS.addEventListener) TTS.addEventListener('voiceschanged', voices);
const LET = {a: '에이', b: '비', c: '씨', d: '디', e: '이', f: '에프', g: '지', h: '에이치'}, DIG = ' 일이삼사오육칠팔';
const plain = h => { const e = document.createElement('div'); e.innerHTML = h.replace(/<\/(p|b|div)>|<br>/g, '. $&'); return e.textContent; };
// 칸 이름과 기호를 우리말로 읽게 바꾼다: 'e4' → '이 사'
const spoken = t => t.replace(/^\d+\/\d+\.\s*/, '').replace(/\s*→\s*/g, '에서 ')
  .replace(/(^|[^a-z])([a-h])([1-8])(?!\d)/g, (_, x, f, r) => `${x}${LET[f]} ${DIG[r]}`).replace(/(^|[^a-z])([a-h])(?= 폰)/g, (_, x, f) => x + LET[f])
  .replace(/\+(?=\d)/g, '플러스 ').replace(/−(?=\d)/g, '마이너스 ').replace(/[()]/g, ', ').replace(/([.?!])(\s*\.)+/g, '$1').replace(/\s+/g, ' ');
function hush() { clearTimeout(ht); hq = []; uts = []; if (TTS) TTS.cancel(); document.body.classList.remove('talk'); }
// 거의 동시에 온 글은 이어서 읽는다. 나중에 온 글은 앞의 글을 끊는다.
function hear(t, force) {
  if (!canHear() || !(D.tts || force) || !/[가-힣]/.test(t) || (!force && $('.exp'))) return; // 설명 창이 열려 있으면 뒤의 글은 읽지 않는다
  const q = hq; hush(); hq = q.concat(t);
  ht = setTimeout(() => {
    // 문장마다 나누어 읽는다. 긴 글은 도중에 끊기는 브라우저가 있다.
    const mine = uts = hq.flatMap(x => spoken(x).match(/[^.?!]+[.?!]*/g) || []).filter(x => /[가-힣]/.test(x)).map(x => { const u = new SpeechSynthesisUtterance(x.trim()); u.lang = 'ko-KR'; if (voice) u.voice = voice; u.rate = D.tts === 1 ? .75 : 1; return u; });
    hq = []; const end = () => { if (uts === mine) document.body.classList.remove('talk'); };
    mine[mine.length - 1].onend = end; for (const u of mine) { u.onerror = end; TTS.speak(u); } document.body.classList.add('talk');
  }, 80);
}
// 휴대 기기는 화면을 처음 누를 때 소리를 열어야 한다
addEventListener('click', () => { if (TTS && D.tts && !TTS.speaking) TTS.speak(new SpeechSynthesisUtterance('')); }, {once: true, capture: true});
addEventListener('pagehide', hush); document.addEventListener('visibilitychange', () => { if (document.hidden) hush(); });
const EAR = '<button class="ear" data-hear="1" aria-label="소리로 듣기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path class="wv" d="M15 9a4.200 4.200 0 0 1 0 6M17.600 6.300a8 8 0 0 1 0 11.400"/></svg></button>';

// ── 컴퓨터 ──
let wk = null, wid = 0; const wq = {};
try { wk = new Worker('engine.js'); wk.onmessage = e => { wq[e.data.id]?.(e.data.m); delete wq[e.data.id]; }; wk.onerror = () => { wk = null; for (const k in wq) { wq[k](null); delete wq[k]; } }; } catch (e) { wk = null; }
async function engine(fen, level, seen) {
  if (wk) { const m = await new Promise(r => { wq[++wid] = r; wk.postMessage({id: wid, fen, level, seen}); }); if (m) return m; }
  await wait(30); return Chess.think(fen, level, seen);
}

// ── 체스판 ──
const pc = v => `<svg class="${v > 0 ? 'w' : 'k'}" viewBox="0 0 40 40" aria-hidden="true"><use href="#p${Math.abs(v)}"/></svg>`;
class Board {
  constructor(el, flip = false) {
    this.el = el; this.flip = flip; this.at = {}; this.arr = []; this.on = null; this.pickable = null; this.cur = -1;
    el.className = 'bd'; el.innerHTML = '<div class="sqs"></div><div class="pcs"></div><svg class="ov" viewBox="0 0 800 800" aria-hidden="true"></svg>';
    this.sq = $('.sqs', el); this.pc = $('.pcs', el); this.ov = $('.ov', el);
    this.grid();
    el.addEventListener('pointerdown', e => this.down(e));
    el.tabIndex = -1;
    el.addEventListener('keydown', e => {
      const d = {ArrowUp: 16, ArrowDown: -16, ArrowLeft: -1, ArrowRight: 1}[e.key];
      if (d) { e.preventDefault(); const n = (this.cur < 0 ? 0 : this.cur) + (this.flip ? -d : d); if (!(n & 136)) this.cur = n; $$('.cur', this.sq).forEach(x => x.classList.remove('cur')); this.cell(this.cur < 0 ? this.cur = 0 : this.cur).classList.add('cur'); }
      if ((e.key === 'Enter' || e.key === ' ') && this.cur >= 0) { e.preventDefault(); this.press(this.cur); }
    });
  }
  grid() {
    let h = ''; this.cells = {};
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const f = this.flip ? 7 - x : x, r = this.flip ? y : 7 - y;
      h += `<i data-s="${r * 16 + f}" class="${(f + r) & 1 ? 'l' : ''}">${x ? '' : `<b>${r + 1}</b>`}${y < 7 ? '' : `<b class="f">${'abcdefgh'[f]}</b>`}</i>`;
    }
    this.sq.innerHTML = h; for (const c of this.sq.children) this.cells[c.dataset.s] = c;
  }
  cell(s) { return this.cells[s]; }
  xy(s) { const f = s & 7, r = s >> 4; return this.flip ? [7 - f, r] : [f, 7 - r]; }
  put(e, s) { const [x, y] = this.xy(s); e.style.left = x * 12.5 + '%'; e.style.top = y * 12.5 + '%'; }
  turn(flip) { if (flip === this.flip) return; this.flip = flip; this.grid(); for (const s in this.at) this.put(this.at[s].e, +s); this.arrows(this.arr); }
  // 판을 그린다. m이 있으면 그 말을 미끄러뜨린다.
  set(p, m) {
    if (m) {
      const go = (a, b) => { const o = this.at[a]; if (!o) return; if (this.at[b]) this.at[b].e.remove(); delete this.at[a]; this.at[b] = o; this.put(o.e, b); };
      go(m.f, m.to); if (m.cs === 1) go(m.to + 1, m.to - 1); if (m.cs === 2) go(m.to - 2, m.to + 1);
    }
    for (let s = 0; s < 128; s++) {
      if (s & 136) continue;
      const v = p.b[s], o = this.at[s];
      if (o && o.v === v) { o.e.classList.remove('gone'); continue; }
      if (o) { o.e.remove(); delete this.at[s]; }
      if (v) { const t = document.createElement('div'); t.innerHTML = pc(v); const e = t.firstChild; this.put(e, s); this.pc.append(e); this.at[s] = {v, e}; }
    }
    this.p = p;
  }
  // 되돌릴 때: 움직임 없이 새로 그린다
  back(p, m) { if (m) { const o = this.at[m.to]; if (o && !this.at[m.f] && o.v === p.b[m.f]) { delete this.at[m.to]; this.at[m.f] = o; this.put(o.e, m.f); } } this.set(p); }
  mark(o = {}) { for (const s in this.cells) { const c = this.cells[s]; c.className = ((+s & 7) + (+s >> 4)) & 1 ? 'l' : ''; if (o[s]) c.classList.add(...o[s].split(' ')); } }
  arrows(l = []) {
    this.arr = l;
    this.ov.innerHTML = l.map(([a, b, c = '#cf2a1c', n]) => {
      const [x, y] = this.xy(a).map(v => v * 100 + 50), [u, w] = this.xy(b).map(v => v * 100 + 50), d = Math.hypot(u - x, w - y), i = (u - x) / d, j = (w - y) / d;
      const ex = u - i * 14, ey = w - j * 14, bx = ex - i * 40, by = ey - j * 40, mx = x + (u - x) * .5, my = y + (w - y) * .5;
      return `<g opacity=".92"><path d="M${x + i * 24} ${y + j * 24}L${bx} ${by}" stroke="${c}" stroke-width="15" stroke-linecap="round"/><path d="M${ex} ${ey}L${bx - j * 25} ${by + i * 25}L${bx + j * 25} ${by - i * 25}Z" fill="${c}"/>${n ? `<circle cx="${mx}" cy="${my}" r="25" fill="${c}" stroke="#fff" stroke-width="4"/><text x="${mx}" y="${my + 2}">${n}</text>` : ''}</g>`;
    }).join('');
  }
  where(e) { const r = this.el.getBoundingClientRect(); let x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8); if (x < 0 || y < 0 || x > 7 || y > 7) return -1; return this.flip ? y * 16 + 7 - x : (7 - y) * 16 + x; }
  // 칸 누르기 모드
  tap(fn) { this.on = fn; this.mover = null; this.sel = -1; this.el.classList.remove('mv'); this.el.tabIndex = fn ? 0 : -1; }
  // 말 옮기기 모드. fn(m)을 부른다.
  move(p, fn, base = {}) { this.shut(); this.on = null; this.mover = {p, fn, base, ms: p.moves()}; this.sel = -1; this.el.classList.add('mv'); this.el.tabIndex = 0; this.mark(base); }
  shut() { const d = $('.promo', this.el); if (d) d.remove(); }
  stop() { this.shut(); this.on = this.mover = null; this.sel = -1; this.el.classList.remove('mv'); }
  press(s) {
    if (this.on) return this.on(s);
    const v = this.mover; if (!v) return;
    if (this.sel >= 0) { const c = v.ms.filter(m => m.f === this.sel && m.to === s); if (c.length) return this.fire(c); }
    if (this.sel === s || !v.ms.some(m => m.f === s)) { this.sel = -1; this.mark(v.base); return; }
    this.choose(s);
  }
  choose(s) { const v = this.mover, o = {...v.base, [s]: 'pick'}; this.sel = s; for (const m of v.ms) if (m.f === s) o[m.to] = (v.base[m.to] || '') + (m.x ? ' cap' : ' dot'); for (const k in o) o[k] = o[k].trim(); this.mark(o); }
  async fire(c) {
    const v = this.mover; this.sel = -1; this.mark(v.base);
    if (c.length > 1) { // 승진할 말을 고른다
      const t = v.p.t, d = document.createElement('div'); d.className = 'promo'; d.innerHTML = [5, 2, 4, 3].map(k => `<button data-k="${k}" aria-label="${KO[k]}">${pc(k * t)}</button>`).join(''); this.el.append(d);
      const k = await new Promise(r => { const f = e => { e.stopPropagation(); const b = e.target.closest('button'); r(b ? +b.dataset.k : 0); }; d.addEventListener('pointerdown', f); d.addEventListener('click', e => { if (!e.detail) f(e); }); }); /* detail 0: 자판으로 누름 */ d.remove(); if (this.mover !== v) return;
      if (!k) { this.back(v.p); return; } c = c.filter(m => m.pr === k);
    }
    v.fn(c[0]);
  }
  down(e) {
    if (e.button) return; const s = this.where(e); if (s < 0) return;
    if (!this.mover) { // 손을 뗄 때 고른다. 화면을 밀어 올리는 손짓은 고르기가 아니다.
      const fn = this.on; if (!fn) return; e.preventDefault();
      const up = q => { if (q.pointerId !== e.pointerId) return; removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (q.type === 'pointerup' && this.on === fn && this.where(q) === s) fn(s); };
      addEventListener('pointerup', up); addEventListener('pointercancel', up); return;
    }
    e.preventDefault();
    const v = this.mover, mine = v.ms.some(m => m.f === s), was = this.sel;
    if (!mine || (was >= 0 && v.ms.some(m => m.f === was && m.to === s))) return this.press(s);
    this.choose(s);
    const o = this.at[s]; if (!o) return;
    const r = this.el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let drag = false;
    const mvf = q => { if (q.pointerId !== e.pointerId) return; if (!drag && Math.hypot(q.clientX - x0, q.clientY - y0) < 7) return; drag = true; o.e.classList.add('drag'); o.e.style.left = (q.clientX - r.left) / r.width * 100 - 6.25 + '%'; o.e.style.top = (q.clientY - r.top) / r.height * 100 - 9 + '%'; };
    const end = q => {
      if (q.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', mvf); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      o.e.classList.remove('drag');
      if (!drag) { if (was === s) { this.sel = -1; this.mark(v.base); } return; }
      this.put(o.e, s); if (q.type === 'pointercancel' || this.mover !== v) return;
      const to = this.where(q), c = v.ms.filter(m => m.f === s && m.to === to); if (c.length) this.fire(c);
    };
    addEventListener('pointermove', mvf); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }
}
const RED = '#cf2a1c', BLUE = '#1f6fe0', GOLD = '#b07c00';

// ── 화면 이동 ──
let view = '', tok = 0;
const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };
// 뒤로 가기에 남지 않는 이동
const swap = h => { if (location.hash === '#' + h) return route(); try { location.replace(location.href.split('#')[0] + '#' + h); } catch (e) { go(h); } };
function route() {
  const h = location.hash.slice(1) || 'home'; tok++; scrollTo(0, 0); hush(); hs = ['', '']; hf = '';
  if (h.startsWith('l-') && LES[h.slice(2)]) { view = h; return open(LES[h.slice(2)]); }
  const V = {home, play: setup, game: resume, task: resume, review, retask: review, family}; view = V[h] ? h : 'home'; V[view]();
}
addEventListener('hashchange', route);
const star = '<svg viewBox="0 0 24 24"><path d="M12 2l3 6.700 7.200.8-5.400 4.900 1.500 7.200L12 18l-6.300 3.600 1.500-7.200L1.800 9.500 9 8.700z"/></svg>';
const stars = n => `<span class="st" role="img" aria-label="별 ${n}개">${[1, 2, 3].map(i => i <= n ? star.replace('<svg', '<svg class="on"') : star).join('')}</span>`;
const got = (id, p = me()) => p.les[id]?.s || 0;
const steps = n => LESSONS.filter(l => l.st === n);
function isOpen(n, p = me()) {
  if (n === 1 || p.open) return true;
  if (n === 2) return steps(1).every(l => l.opt || got(l.id, p)) || steps(2).some(l => got(l.id, p));
  return isOpen(2, p) && LESSONS.filter(l => l.g === '전술').filter(l => got(l.id, p)).length >= 8;
}
function next(not) {
  for (const n of [1, 2, 3]) if (isOpen(n)) { const l = steps(n).find(l => !l.opt && !got(l.id)); if (l) return l; }
  return LESSONS.filter(l => !l.opt && isOpen(l.st) && l.id !== not).sort((a, b) => got(a.id) - got(b.id))[0];
}

function home() {
  const p = me(), n = next(), G = p.game && !p.game.done;
  const won = k => { const w = p.win[k]; return w ? `${w[0]}승 ${w[2]}패${w[1] ? ` ${w[1]}무` : ''}` : '아직 안 둠'; };
  const block = k => {
    const L = steps(k), o = isOpen(k), gs = [...new Set(L.map(l => l.g || ''))];
    const c = L.filter(l => !l.opt && got(l.id)).length;
    return `<section class="band s${k}"><h2>${STEPS[k].t}</h2><p>${STEPS[k].d} (${c}/${L.filter(l => !l.opt).length} 통과)</p>
      ${o ? '' : `<p class="lock">${k === 2 ? '첫 걸음의 수업을 모두 통과하면 열린다.' : '전술 수업 8개를 통과하면 열린다.'}</p>`}
      ${gs.map(g => (g ? `<h3>${g}</h3>` : '') + `<div class="grid">${L.filter(l => (l.g || '') === g).map(l => `<button class="les ${l === n ? 'now' : ''}" data-l="${l.id}" ${o ? '' : 'disabled'}><span>${l.t}</span>${stars(got(l.id))}</button>`).join('')}</div>`).join('')}</section>`;
  };
  app.innerHTML = `<section class="hero"><div class="top"><h1>체스 세 걸음</h1><button class="gear" data-go="family">설정·기록</button></div>
    <div class="who" role="group" aria-label="학생 고르기">${['p1', 'p2'].map(k => `<button data-who="${k}" aria-pressed="${k === D.cur}">${esc(D.p[k].name)}</button>`).join('')}</div>
    <div class="in"><div class="fr"><div id="hb"></div></div><div class="nx"><div class="hd"><h2>${n.t}</h2>${EAR}</div><p>${n.d}</p><button class="go" data-l="${n.id}">${p.les[n.id] || Object.keys(p.les).length ? '이어서 하기' : '시작하기'}</button>${G ? '<button class="alt" data-go="game">두던 판 이어서 두기</button>' : `<button class="alt" data-q="${p.lvl}">바로 체스 두기</button>`}</div></div></section>
    <section class="band play"><h2>체스 두기</h2><p>상대를 누르면 바로 시작한다. 너는 백이다. 코치는 대국이 끝난 뒤에만 말한다.</p>
    <div class="lvs">${[1, 2, 3, 4, 5, 6].map(i => `<button data-q="${i}" class="${i === p.lvl ? 'now' : ''}">${i}. ${LVN[i]}<small>${won(i)}</small></button>`).join('')}</div>
    <div class="row"><button data-new="cpu">골라서 대국<small>색, 코치, 시작하는 판</small></button><button data-new="duo">둘이서 대국<small>한 화면에서 번갈아 둔다</small></button>${p.game && p.game.done && p.game.mv.length ? '<button data-go="review">지난 대국 복기</button>' : ''}</div></section>
    ${block(1)}${block(2)}${block(3)}
    <footer class="foot">전술 문제는 Lichess 공개 자료(CC0)를 쓴다. 안전 문제는 실제 대국의 판으로 만들었다.</footer>`;
  hero(n);
}
function hero(n) {
  const B = new Board($('#hb'));
  if (n.fens || n.fen) { B.set(new Pos(n.fens || n.fen)); return; }
  if (n.demo) { const p = new Pos(n.demo[0]), m = p.find(n.demo[1].split(' ')[0]); B.set(p); B.arrows([[m.f, m.to, BLUE]]); return; }
  if (n.st === 1 && BY.scan) { // 상대 퀸 하나를 골라 그 말이 노리는 내 말을 보인다
    const p = new Pos(BY.scan[19][3]), x = enemies(p, -p.t).find(x => x.k !== 1 && x.a.length > 1) || enemies(p, -p.t).find(x => x.a.length); B.turn(p.t < 0); B.set(p); B.mark({[x.s[0]]: 'pick'}); B.arrows(x.a); return;
  }
  // 안전한 칸과 위험한 칸을 함께 보인다
  const p = new Pos('r3k2r/pp3ppp/2pb4/5b2/8/2N5/PPP2PPP/R3K2R w KQkq - 0 1'), f = sq('c3'), o = {[f]: 'pick'};
  B.set(p); for (const m of p.moves().filter(m => m.f === f)) { p.do(m); o[m.to] = p.moves(true).some(x => x.to === m.to) ? 'bad' : 'good'; p.undo(); }
  B.mark(o);
}
// 되돌릴 수 없는 단추: 잠시 뒤에 한 번 더 눌러야 한다. 빠르게 두 번 누른 것은 한 번으로 본다.
const sure = (b, t) => {
  const d = b.dataset; if (d.y) return Date.now() - d.y > 500;
  const h = b.innerHTML; d.y = Date.now(); b.textContent = t; setTimeout(() => { if (b.isConnected) { delete d.y; b.innerHTML = h; } }, 3000); return false;
};
const live = () => { const g = me().game; return !!g && !g.done && g.mv.length > 1; }; // 두던 판이 있는가
app.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.hear) { // 읽는 중에 누르면 멈춘다
    if (document.body.classList.contains('talk')) return hush();
    if ($('.exp')) hear($('.exp .tx').textContent, 1);
    else if ($('#say')) { hear(plain($('#say').innerHTML), 1); hear(fbText(), 1); } else hear(`${$('.nx h2').textContent}. ${$('.nx p').textContent}`, 1);
  }
  else if (d.l) go('l-' + d.l); else if (d.go) (/^re/.test(d.go) ? swap : go)(d.go); // 복기는 끝난 대국 화면을 대신한다
  else if (d.who) { D.cur = d.who; SET.lvl = SET.coach = 0; local(); home(); }
  else if (d.q) { if (!live() || sure(b, '두던 판을 버린다')) quick(+d.q); }
  else if (d.again) quick(G.lvl, G.side, G.coach);
  else if (d.new) { SET.type = d.new; SET.les = null; go('play'); }
  else if (d.x) explain(LES[d.x]);
});

// ── 수업 틀 ──
const frame = (t, n, x) => {
  app.innerHTML = `<main class="scr"><div class="bar"><button data-go="home">홈</button><h1>${t}</h1>${x ? `<button data-x="${x}">설명</button>` : ''}<div class="dots">${n > 1 ? '<i></i>'.repeat(n) : ''}</div></div><div class="stage"><div class="say"><div id="say" aria-live="polite"></div>${EAR}</div><div class="bdw"><div id="bd"></div></div><div class="act" id="act" aria-live="polite"></div></div></main>`;
  return new Board($('#bd'));
};
// mute: 화면에만 쓰고 읽지 않는다. 바로 앞과 같은 글은 다시 읽지 않는다.
const say = (t, s = '', mute) => { $('#say').innerHTML = `<div>${t}${s ? `<br><small>${s}</small>` : ''}</div>`; if (mute) return; const a = plain(t), b = plain(s); if (a !== hs[0]) hear(a); if (b !== hs[1]) hear(b); hs = [a, b]; };
const fbText = () => { const e = $('#act .fb:not([data-mute])'); return e ? plain(e.innerHTML) : ''; };
const act = h => { $('#act').innerHTML = h; const t = fbText(), p = hf.replace(/[.\s]+$/, ''); hear(p && t.startsWith(p) ? t.slice(p.length) : t); hf = t; };
// 단추 하나를 기다린다
// 막 나타난 단추는 잠깐 받지 않는다. '다음'을 두 번 누르면 새 문제의 답까지 눌리기 때문이다.
const press = (sel = '[data-a]') => new Promise(r => { const t = Date.now(); for (const b of $$('#act ' + sel)) b.onclick = () => { if (Date.now() - t < 300) return; hush(); r(b.dataset.a); }; });
const fb = (ok, t, s = '') => `<div class="fb ${ok === true ? '' : ok === false ? 'no' : 'nt'}"><b>${t}</b>${s}</div>`;
const nextBtn = (t = '다음') => `<div class="btns"><button class="go" data-a="n">${t}</button></div>`;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const count = p => { const k = today(); p.days[k] = (p.days[k] || 0) + 1; const ks = Object.keys(p.days).sort(); while (ks.length > 60) delete p.days[ks.shift()]; };

function poolOf(l) {
  if (l.src === '*') return ['fork', 'pin', 'skewer', 'disc', 'remove', 'decoy', 'lure', 'trap', 'mate1', 'back', 'mate2', 'free', 'long'].flatMap(k => BY[k]);
  let a = BY[l.id === 'calc' ? 'long' : l.src || l.id] || []; if (l.half != null) a = a.filter((_, i) => (l.src === 'long' ? i % 3 !== 2 : i % 2 === l.half));
  return l.id === 'calc' ? a.filter((_, i) => i % 3 === 2).concat(BY.lure.filter(x => x[4].split(' ').length >= 6), BY.decoy) : a;
}
function rec(l) { const p = me(); return p.les[l.id] = p.les[l.id] || {s: 0, r: l.k === 'calc' ? 600 : 0, seen: [], n: 0}; }
function pick(l, used) {
  const p = me(), R = rec(l), a = l.k === 'calc' ? poolOf(l).filter(x => x[4].split(' ').length >= calcN(R)) : poolOf(l), lo = Math.min(...a.map(x => x[2]));
  if (R.r < lo + 40 && l.k !== 'calc') R.r = lo + 40;
  if (used.size < 2 && l.src !== '*') { const i = p.rev.findIndex(x => x[0] === l.id && !used.has(x[1])); if (i >= 0) { const it = a.find(x => x[1] === p.rev[i][1]); p.rev.splice(i, 1); if (it) return it; } }
  let c = a.filter(x => !used.has(x[1]) && !R.seen.includes(x[1])); if (c.length < 5) { R.seen = R.seen.slice(-Math.floor(a.length / 4)); c = a.filter(x => !used.has(x[1]) && !R.seen.includes(x[1])); }
  const t = l.k === 'calc' ? 0 : R.r; c = l.k === 'calc' ? c.sort(() => Math.random() - .5) : c.sort((x, y) => Math.abs(x[2] - t) - Math.abs(y[2] - t));
  return c[Math.floor(Math.random() * Math.min(l.k === 'calc' ? c.length : 5, c.length))];
}

async function open(l) {
  if (!isOpen(l.st)) return swap('home');
  const T = me().task; if (T && !T.done && T.les === l.id && T.mv.length) return swap('task'); // 두던 수업 대국을 잇는다
  if (l.k === 'safe') { SET = {...SET, type: 'cpu', coach: 3, les: 'safe'}; return swap('play'); }
  if (l.k === 'end') return begin({type: 'cpu', start: l.fens, side: 1, lvl: 5, coach: {1: 1, [-1]: 0}, who: {1: D.cur}, les: l.id});
  const my = tok, B = frame(l.t, l.n, l.k === 'line' ? '' : l.id);
  if (l.k === 'line') return line(l, B, my);
  if (!PZ) { say('문제를 불러온다.', '', 1); try { await load(); } catch (e) { act(fb(false, '문제를 불러오지 못했다.', '인터넷 연결을 확인하라.') + '<div class="btns"><button class="go" data-a="r">다시 시도</button></div>'); await press(); return my === tok && route(); } if (my !== tok) return; }
  const intro = !me().les[l.id];
  if (l.demo && intro) { await demo(l, B, my); if (my !== tok) return; }
  else if (intro) { say(l.d); B.set(new Pos(l.k === 'pz' && l.src !== '*' ? BY[l.src || l.id][0][3] : poolOf(l)[0][3])); if (l.id === 'trade') act(points()); act($('#act').innerHTML + nextBtn('시작')); await press(); if (my !== tok) return; }
  // run: 풀던 묶음. u는 나온 문제, r은 맞았는지. 나갔다 와도 풀던 문제부터 잇는다.
  const run = me().run[l.id] = me().run[l.id] || {u: [], r: []}, res = run.r, used = new Set(run.u), R = rec(l), dots = $$('.dots i'); res.forEach((ok, i) => { dots[i].className = ok ? 'o' : 'x'; });
  for (let i = res.length; i < l.n; i++) {
    let it = run.u[i] && poolOf(l).find(x => x[1] === run.u[i]); if (!it) { it = pick(l, used); used.add(it[1]); run.u[i] = it[1]; save(); } act('');
    B.stop(); B.mark(); B.arrows();
    const ok = await ({set: qSet, trade: qTrade, thr: qThr, pz: qPz, calc: qCalc, scan: qScan, sweep: qSweep, after: qAfter, next2: qNext})[l.k](l, it, B, my);
    if (my !== tok) return;
    res.push(ok); dots[i].className = ok ? 'o' : 'x';
    R.r += ok ? (R.n || l.k === 'calc' ? 40 : 70) : -35; R.seen.push(it[1]); R.seen = R.seen.slice(-80);
    if (l.k === 'calc') R.r = Math.max(600, Math.min(1000, R.r));
    if (!ok && l.src !== '*' && l.k !== 'calc') { const p = me(); p.rev = p.rev.filter(x => x[1] !== it[1]); p.rev.push([l.id, it[1]]); p.rev = p.rev.slice(-60); }
    count(me()); save();
    await press(); if (my !== tok) return;
  }
  delete me().run[l.id]; const c = res.filter(Boolean).length, s = c === l.n ? 3 : c >= l.n * .875 || (l.n < 8 && c === l.n - 1) ? 2 : c >= l.n * .75 ? 1 : 0;
  finish(l, Math.min(s, 3), `${l.n}문제 중 ${c}문제를 맞혔다.`, c === l.n ? '모두 맞혔다.' : s ? '틀린 문제는 다음 묶음에 다시 나온다.' : `${Math.ceil(l.n * .75)}문제를 맞히면 통과한다. 다시 하라. 문제가 조금 쉬워진다.`);
}
function finish(l, s, a, b) {
  const R = rec(l), was = isOpen(2) + isOpen(3); R.n++; R.s = Math.max(R.s, s); save(); snd(s ? 'win' : 'no');
  const nx = next(l.id), up = isOpen(2) + isOpen(3) > was;
  say(a, b);
  act(`<div class="fb ${s ? '' : 'nt'}"><b>${s ? '통과했다.' : '아직 통과하지 못했다.'}</b>${stars(s)}${up ? '<p>다음 걸음이 열렸다.</p>' : ''}</div><div class="btns"><button data-a="again">다시 하기</button>${s ? `<button class="go" data-l="${nx.id}">다음: ${nx.t}</button>` : ''}</div>`);
  const r = $('[data-a=again]'); r.onclick = () => { go('l-' + l.id); };
}
const points = () => `<div class="capd" style="gap:12px;font-weight:600">${[1, 2, 3, 4, 5].map(k => `<span style="display:inline-flex;align-items:center;gap:3px"><svg class="w" viewBox="0 0 40 40" style="width:28px;height:28px"><use href="#p${k}"/></svg>${VAL[k]}점</span>`).join('')}</div>`;

// 설명 창. 풀던 문제 위에 띄운다. 문제와 진행은 그대로 둔다.
function explain(l) {
  const w = document.createElement('dialog'), mv = l.demo ? l.demo[1].split(' ') : [], read = t => { if (D.tts) hear(t, 1); }; w.className = 'exp'; w.setAttribute('aria-label', `${l.t} 설명`);
  w.innerHTML = `<div class="in"><div class="hd"><h2>${l.t}</h2>${EAR}</div>${l.demo ? '<div class="eb"><div></div></div>' : ''}<p class="tx" aria-live="polite">${l.d}</p>${l.id === 'trade' ? points() : ''}<div class="btns">${l.demo ? '<button data-b="d">예시 보기</button>' : ''}<button class="go" data-b="c" autofocus>이어서 하기</button></div></div>`;
  app.append(w); const tx = $('.tx', w), b = $('[data-b=d]', w);
  if (b) {
    const E = new Board($('.eb div', w)); let p = new Pos(l.demo[0]), i = 0; E.set(p);
    b.onclick = () => { // 한 번 누를 때마다 한 수씩 보인다
      if (i === mv.length) { p = new Pos(l.demo[0]); i = 0; E.set(p); E.mark(); E.arrows(); tx.textContent = l.d; }
      else { const m = p.find(mv[i]); p.do(m); E.set(p, m); E.mark({[m.f]: 'last', [m.to]: 'last'}); E.arrows(i % 2 ? [] : targets(p, m.to)); snd(m.x ? 'cap' : 'mv'); tx.textContent = l.demo[2][i++]; }
      b.textContent = i === mv.length ? '예시 처음으로' : i ? '다음 수' : '예시 보기'; read(tx.textContent);
    };
  }
  $('[data-b=c]', w).onclick = () => w.close();
  w.onclick = e => { if (e.target === w) w.close(); };
  w.onclose = () => { w.remove(); hush(); const s = plain($('#say').innerHTML); if (!fbText() && !s.startsWith(l.d)) hear(s); }; // 풀던 문제를 다시 읽어 준다
  w.showModal(); read(l.d);
}
async function demo(l, B, my) {
  const p = new Pos(l.demo[0]); B.set(p); say(l.d); act(nextBtn('예시 보기')); await press(); if (my !== tok) return;
  const mv = l.demo[1].split(' ');
  for (let i = 0; i < mv.length; i++) {
    const m = p.find(mv[i]); B.mark({[m.f]: 'last', [m.to]: 'last'}); p.do(m); B.set(p, m); snd(m.x ? 'cap' : 'mv'); say(l.demo[2][i]);
    B.arrows(i % 2 ? [] : p.free && targets(p, m.to));
    act(nextBtn(i < mv.length - 1 ? '다음 수' : '문제 풀기')); await press(); if (my !== tok) return;
  }
}
// 방금 옮긴 말이 공격하는 상대 말
function targets(p, s) { const o = [], t = Math.sign(p.b[s]); for (let a = 0; a < 128; a++) if (!(a & 136) && p.b[a] * t < -1 && p.sees(s, a)) o.push([s, a, BLUE]); return o; }

// ── 문제 1: 칸을 모두 누르기 ──
async function qSet(l, it, B, my) {
  const p = new Pos(it[3] + ' 0 1'), side = l.id === 'see' ? 1 : p.t; B.turn(side < 0); B.set(p);
  let cand, ans, base = {}; const by = {}; // by[s]: 그 칸을 공격하는 칸들
  if (l.id === 'see') { cand = it[4].match(/../g).map(sq); ans = cand.filter(s => (by[s] = p.hitters(s, -1)).length); }
  else if (l.id === 'dest') {
    const f = sq(it[4]); base[f] = 'pick'; cand = []; ans = [];
    for (const m of p.moves().filter(m => m.f === f)) { cand.push(m.to); p.do(m); by[m.to] = p.moves(true).filter(x => x.to === m.to).map(x => x.f); p.undo(); if (by[m.to].length) ans.push(m.to); }
  } else { const q = p.pass(); ans = q.free().map(x => (by[x.s] = [x.m.f], x.s)); cand = null; }
  const sel = new Set();
  const draw = () => { const o = {...base}; if (cand) for (const s of cand) o[s] = p.b[s] ? 'candp' : 'cand'; for (const s of sel) o[s] = cand && !p.b[s] ? 'sel' : 'selp'; B.mark(o); const b = $('[data-a=k]'); if (b) b.disabled = !sel.size; };
  say(l.q, l.id === 'see' ? '' : `너는 ${col(side)}이다.`);
  act('<div class="btns"><button class="go" data-a="k" disabled>확인</button></div>');
  B.tap(s => { if (cand ? !cand.includes(s) : p.b[s] * side <= 0) return; sel.has(s) ? sel.delete(s) : sel.add(s); snd('mv'); draw(); }); draw();
  await press(); if (my !== tok) return; B.tap(null);
  const miss = ans.filter(s => !sel.has(s)), extra = [...sel].filter(s => !ans.includes(s)), ok = !miss.length && !extra.length;
  const o = {...base}; for (const s of cand || []) o[s] = ans.includes(s) ? 'bad' : 'good'; if (!cand) for (const s of ans) o[s] = 'bad'; for (const s of extra) o[s] = 'good'; for (const s of miss) o[s] = 'miss';
  B.mark(o); B.arrows((miss.length ? miss : ok ? ans : []).flatMap(s => by[s].slice(0, 2).map(a => [a, s])));
  snd(ok ? 'ok' : 'no');
  let tx = '';
  if (l.id === 'hang') {
    tx = ans.map(s => { const g = p.hitters(s, side).length; return `<p>${name(s)} ${KO[p.b[s] * side]}: 상대 ${jo(kd(p, by[s][0]), '이가')} 잡는다. ${g ? '지키는 말이 있지만 교환이 손해다.' : '지키는 말이 없다.'}</p>`; }).join('');
    for (const s of extra) tx += `<p>${name(s)} ${KO[p.b[s] * side]}: ${s === p.k[side] ? '킹은 잡히지 않는다.' : p.hitters(s, -side).length ? '공격받지만 손해가 없다.' : '공격받지 않는다.'}</p>`;
  } else {
    if (miss.length) tx += `<p>놓친 칸: ${miss.map(s => `${name(s)}(${[...new Set(by[s].map(a => kd(p, a)))].join(', ')})`).join(', ')}</p>`;
    if (extra.length) tx += `<p>안전한 칸: ${extra.map(name).join(', ')}</p>`;
    if (ok) tx = '<p>빨간 칸은 위험하다. 파란 칸은 안전하다.</p>';
  }
  act(fb(ok, ok ? '맞다.' : '다시 확인하라.', tx) + nextBtn()); return ok;
}
// ── 한 말씩 읽기 ── 상대 말을 퀸, 룩, 비숍, 나이트, 폰의 순서로 하나씩 읽는다
const ORD = [5, 4, 3, 2, 1, 6];
function enemies(p, t) { // t 쪽 말을 읽는 순서로 묶는다. 폰은 한 묶음이다.
  const o = [];
  for (const k of ORD) {
    const l = []; for (let s = 0; s < 128; s++) if (!(s & 136) && p.b[s] === k * t) l.push(s);
    if (k === 1) { if (l.length) o.push({k, s: l}); } else for (const s of l) o.push({k, s: [s]});
  }
  for (const x of o) x.a = x.s.flatMap(f => { const r = []; for (let s = 0; s < 128; s++) if (!(s & 136) && p.b[s] * t < 0 && p.sees(f, s)) r.push([f, s]); return r; });
  return o.filter(x => x.k !== 6 || x.a.length);
}
const uniq = l => [...new Set(l)];
async function qScan(l, it, B, my) {
  const p = new Pos(it[3] + ' 0 1'), side = p.t, st = enemies(p, -side), done = [], hot = {}; let bad = 0; B.turn(side < 0); B.set(p);
  const strip = i => `<div class="ord" aria-hidden="true">${st.map((x, j) => `<span class="${j === i ? 'c' : done[j] == null ? '' : done[j] ? 'o' : 'x'}">${pc(-side * x.k)}</span>`).join('')}</div>`;
  const ask = async (base, i, ans, lab) => { // 내 말을 골라서 답한다
    const sel = new Set(), draw = () => { const o = {...base}; for (const s of sel) o[s] = 'selr'; B.mark(o); $('[data-a=k]').textContent = sel.size ? `이 말이다 (${sel.size})` : lab; };
    act(strip(i) + `<div class="btns"><button class="go" data-a="k">${lab}</button></div>`);
    B.tap(s => { if (p.b[s] * side <= 0) return; sel.has(s) ? sel.delete(s) : sel.add(s); snd('mv'); draw(); }); draw();
    await press(); if (my !== tok) return null; B.tap(null);
    const miss = ans.filter(s => !sel.has(s)), ex = [...sel].filter(s => !ans.includes(s)); return {ok: !miss.length && !ex.length, miss, ex};
  };
  for (let i = 0; i < st.length; i++) {
    const x = st[i], ans = uniq(x.a.map(a => a[1])), base = {}, nm = x.k === 1 ? '폰들' : KO[x.k]; for (const s of x.s) base[s] = 'pick'; B.arrows();
    say(`${i + 1}/${st.length}. 노란 ${jo(nm, '을를')} 보라. ${x.k === 1 ? '이 폰들이' : '이 말이'} 잡을 수 있는 내 말을 모두 눌러라.`, `너는 ${col(side)}이다. 없으면 '없다'를 눌러라.`);
    const r = await ask(base, i, ans, '없다'); if (!r) return;
    done[i] = r.ok; if (!r.ok) bad++; for (const s of ans) hot[s] = 'zone';
    const o = {...base}; for (const s of ans) o[s] = r.miss.includes(s) ? 'miss' : 'bad'; for (const s of r.ex) o[s] = 'good'; B.mark(o); B.arrows(x.a); snd(r.ok ? 'ok' : 'no');
    if (r.ok) { act(strip(-1) + `<div class="btns"><button class="go" disabled>맞다</button></div>`); await wait(ans.length ? 800 : 450); if (my !== tok) return; continue; }
    act(strip(-1) + fb(false, '다시 확인하라.', `${r.miss.length ? `<p>놓친 말: ${r.miss.map(s => `${name(s)} ${kd(p, s)}`).join(', ')}</p>` : ''}${r.ex.length ? `<p>잡을 수 없는 말: ${r.ex.map(s => `${name(s)} ${kd(p, s)}`).join(', ')}</p>` : ''}`) + nextBtn(i < st.length - 1 ? '다음 말' : '합치기')); await press(); if (my !== tok) return;
  }
  // 합치기: 공격받는 말 중에서 정말 위험한 말
  B.arrows(); const q = p.pass().free(), ans = q.map(x => x.s);
  say('이제 합쳐라. 빨간 칸의 말은 공격받는다. 그중 상대가 잡으면 내가 손해인 말을 모두 눌러라.', "지키는 말이 있는지 보라. 없으면 '없다'를 눌러라.");
  const r = await ask(hot, -1, ans, '없다'); if (!r) return; if (!r.ok) bad++;
  const o = {...hot}; for (const s of ans) o[s] = r.miss.includes(s) ? 'miss' : 'bad'; for (const s of r.ex) o[s] = 'good'; B.mark(o); B.arrows(q.map(x => [x.m.f, x.s]));
  const ok = bad <= 1; snd(ok ? 'ok' : 'no');
  act(strip(-1) + fb(ok, bad ? `실수가 ${bad}번 있었다.` : '모두 맞다.', `<p>${ans.length ? `위험한 말: ${ans.map(s => `${name(s)} ${kd(p, s)}`).join(', ')}` : '공격받는 말은 있지만 모두 손해가 아니다.'}</p>${bad ? '<p>실수는 한 번까지 괜찮다.</p>' : ''}`) + nextBtn()); return ok;
}
// ── 혼자 훑기 ──
async function qSweep(l, it, B, my) {
  const p = new Pos(it[3] + ' 0 1'), side = p.t, by = {}; for (const x of enemies(p, -side)) for (const [f, s] of x.a) (by[f] = by[f] || []).push(s);
  const ans = Object.keys(by).map(Number), sel = new Set(); B.turn(side < 0); B.set(p);
  say(l.q, `너는 ${col(side)}이다. ${rec(l).r < 850 ? `모두 ${ans.length}개다.` : '개수는 알려 주지 않는다.'} 퀸, 룩, 비숍, 나이트, 폰의 순서로 보라.`);
  const draw = () => { const o = {}; for (const s of sel) o[s] = 'selr'; B.mark(o); const b = $('[data-a=k]'); b.disabled = !sel.size; b.textContent = sel.size ? `확인 (${sel.size})` : '확인'; };
  act('<div class="btns"><button class="go" data-a="k">확인</button></div>'); B.tap(s => { if (p.b[s] * side >= 0) return; sel.has(s) ? sel.delete(s) : sel.add(s); snd('mv'); draw(); }); draw();
  await press(); if (my !== tok) return; B.tap(null);
  const miss = ans.filter(s => !sel.has(s)), ex = [...sel].filter(s => !by[s]), ok = !miss.length && !ex.length, o = {};
  for (const s of ans) o[s] = 'bad'; for (const s of miss) o[s] = 'miss'; for (const s of ex) o[s] = 'good'; B.mark(o); B.arrows((miss.length ? miss : ans).flatMap(f => by[f].map(s => [f, s]))); snd(ok ? 'ok' : 'no');
  act(fb(ok, ok ? '맞다.' : '다시 확인하라.', (miss.length ? miss.map(f => `<p>놓친 말: ${name(f)} ${kd(p, f)}. ${by[f].map(s => `${name(s)} ${kd(p, s)}`).join(', ')}을 노린다.</p>`.replace(/([가-힣])을 노린다/, (_, c) => jo(c, '을를') + ' 노린다')).join('') : '') + (ex.length ? `<p>아무것도 공격하지 않는 말: ${ex.map(s => `${name(s)} ${kd(p, s)}`).join(', ')}</p>` : '')) + nextBtn()); return ok;
}
// ── 옮긴 뒤 읽기 ──
async function qAfter(l, it, B, my) {
  const p0 = new Pos(it[3] + ' 0 1'), side = p0.t, m = p0.find(it[4]), p = p0.copy(); p.do(m); B.turn(side < 0); B.set(p0); B.arrows([[m.f, m.to, BLUE]]);
  say(`너는 ${col(side)}이다. ${jo(KO[m.p], '을를')} ${name(m.to)} 칸으로 옮긴다.`, '판이 어떻게 바뀌는지 먼저 생각하라.'); act('<div class="btns"><button class="go" data-a="n">옮기기</button></div>');
  await press(); if (my !== tok) return; B.arrows(); B.set(p, m); snd('mv'); const base = {[m.f]: 'last', [m.to]: 'last'}; B.mark(base);
  const f = p.free()[0]; say(l.q, '그런 말이 없으면 아래 단추를 눌러라.'); act('<div class="btns"><button data-a="x">모두 안전하다</button></div>');
  const a = await Promise.race([press(), new Promise(r => B.tap(s => { if (p.b[s] * side > 0) r(s); }))]); if (my !== tok) return; B.tap(null);
  const ok = f ? a === f.s : a === 'x'; let t;
  if (f) {
    const w = `${name(f.s)} ${kd(p, f.s)}`, at = f.m.f;
    t = f.s === m.to ? '옮긴 칸이 위험한 칸이다.' : p0.sees(m.f, f.s) ? `옮긴 ${jo(KO[m.p], '이가')} ${jo(w, '을를')} 지키고 있었다. 이제 지키는 말이 부족하다.` : !p0.sees(at, f.s) ? `옮긴 ${jo(KO[m.p], '이가')} 상대의 길을 막고 있었다. 이제 길이 열렸다.` : '옮긴 말이 내 말의 지키는 길을 막았다.';
    t = `<p>상대 ${jo(kd(p, at), '이가')} ${jo(w, '을를')} 잡는다. ${t}</p>`; B.mark({...base, [f.s]: ok ? 'bad' : 'miss', ...(!ok && a !== 'x' ? {[a]: 'good'} : {})}); B.arrows([[at, f.s]]);
  } else { t = '<p>옮긴 말은 공격받는다. 그러나 상대가 잡아도 이득이 없다.</p>'; if (a !== 'x') B.mark({...base, [a]: 'good'}); B.arrows(p.moves(true).filter(x => x.to === m.to).map(x => [x.f, x.to, GOLD])); }
  snd(ok ? 'ok' : 'no'); act(fb(ok, ok ? '맞다.' : f ? '다시 확인하라.' : '아니다. 모두 안전하다.', t) + nextBtn()); return ok;
}
// ── 다음 위협 읽기 ──
async function qNext(l, it, B, my) {
  const p = new Pos(it[3] + ' 0 1'), side = -p.t, mv = it[4].split(' '), m = p.find(mv[0]), all = p.moves().filter(x => x.f === m.f); B.turn(side < 0); B.set(p); const base = {[m.f]: 'pick'}; B.mark(base);
  say(`1단계. 상대 차례다. 노란 ${jo(KO[m.p], '이가')} 한 번 움직인다. 내 말 두 개를 함께 공격하는 칸을 눌러라.`, `너는 ${col(side)}이다. 폰은 세지 않는다. 내가 바로 잡을 수 있는 칸은 답이 아니다.`); act('');
  let s; for (;;) { s = await new Promise(r => B.tap(r)); if (my !== tok) return; if (all.some(x => x.to === s)) break; if (s !== m.f) act(fb(null, '그 칸으로 갈 수 없다.', `<p>${jo(KO[m.p], '이가')} 갈 수 있는 칸을 다시 보라.</p>`)); }
  B.tap(null); const ok1 = s === m.to; snd(ok1 ? 'ok' : 'no');
  if (!ok1) {
    const x = all.find(x => x.to === s); p.do(x); const n = hits(p, s, side).length, g = p.swap(s); p.undo();
    B.mark({...base, [s]: 'good', [m.to]: 'miss'}); act(fb(false, `답은 ${name(m.to)}이다.`, `<p>${n < 2 ? `${name(s)}에서는 내 말 두 개를 공격하지 못한다.` : g ? `${name(s)}에서는 내가 그 말을 잡을 수 있다.` : ''}</p>`) + nextBtn('2단계')); await press(); if (my !== tok) return;
  } else { await wait(350); if (my !== tok) return; }
  p.do(m); B.set(p, m); snd('mv'); const b2 = {[m.f]: 'last', [m.to]: 'pick'}, ans = hits(p, m.to, side), sel = new Set();
  say(`2단계. 상대 ${jo(KO[m.p], '이가')} ${name(m.to)} 칸으로 갔다. 이 말이 공격하는 내 말을 모두 눌러라.`, '폰은 누르지 않아도 된다.');
  const draw = () => { const o = {...b2}; for (const s of sel) o[s] = 'selr'; B.mark(o); $('[data-a=k]').disabled = !sel.size; }; act('<div class="btns"><button class="go" data-a="k">확인</button></div>');
  B.tap(s => { if (p.b[s] * side <= 0) return; sel.has(s) ? sel.delete(s) : sel.add(s); snd('mv'); draw(); }); draw(); await press(); if (my !== tok) return; B.tap(null);
  const miss = ans.filter(s => !sel.has(s)), ex = [...sel].filter(s => !p.sees(m.to, s)), ok2 = !miss.length && !ex.length, ok = ok1 && ok2; snd(ok2 ? 'ok' : 'no');
  const o = {...b2}; for (const s of ans) o[s] = miss.includes(s) ? 'miss' : 'bad'; for (const s of ex) o[s] = 'good'; B.mark(o); B.arrows(ans.map(s => [m.to, s]));
  act(fb(ok, ok ? '맞다.' : ok2 ? '2단계는 맞다. 1단계를 다시 연습하라.' : '다시 확인하라.', `<p>${ans.includes(p.k[side]) ? `체크다. 킹이 피해야 한다. 그다음 상대가 ${ans.filter(s => s !== p.k[side]).map(s => jo(`${name(s)} ${kd(p, s)}`, '을를')).join(', ')} 노린다.` : `${ans.map(s => `${name(s)} ${kd(p, s)}`).join(', ')} 중에서 하나만 구할 수 있다.`} 이런 칸을 미리 찾으면 막을 수 있다.</p>`) + nextBtn()); return ok;
}
const hits = (p, s, side) => { const o = []; for (let a = 0; a < 128; a++) if (!(a & 136) && p.b[a] * side > 1 && p.sees(s, a)) o.push(a); return o; };
// ── 문제 2: 교환 계산 ──
async function qTrade(l, it, B, my) {
  const p = new Pos(it[3] + ' 0 1'), side = p.t, m0 = p.find(it[4]); B.turn(side < 0); B.set(p); B.arrows([[m0.f, m0.to, BLUE]]);
  const g = p.trade(m0), ans = Math.sign(g);
  say(l.q, `너는 ${col(side)}이다. 싼 말부터 잡는다고 계산하라.`);
  act(points() + '<div class="btns"><button data-a="1">이득</button><button data-a="0">같음</button><button data-a="-1">손해</button></div>');
  const a = +await press(); if (my !== tok) return; const ok = a === ans; snd(ok ? 'ok' : 'no');
  // 교환 순서를 보인다
  const q = p.copy(), seq = []; let m = m0, first = true;
  while (m) { seq.push([m, q.t]); q.do(m); if (!q.swap(m0.to)) break; const c = q.moves(true).filter(x => x.to === m0.to).sort((x, y) => VAL[x.p] - VAL[y.p]); m = c[0]; }
  const res = fb(ok, ok ? '맞다.' : `아니다. 답은 '${ans > 0 ? '이득' : ans < 0 ? '손해' : '같음'}'이다.`, '<p id="sum"></p>');
  act(res); const r = p.copy(); let tot = 0; B.arrows();
  for (const [x, t] of seq) { tot += (t === side ? 1 : -1) * VAL[x.x]; B.mark({[x.f]: 'last', [x.to]: 'last'}); r.do(x); B.set(r, x); $('#sum').insertAdjacentHTML('beforeend', `${t === side ? '나는' : '상대는'} ${jo(KO[x.x], '을를')} 잡는다. ${t === side ? '+' : '−'}${VAL[x.x]}점<br>`); await wait(750); if (my !== tok) return; }
  $('#sum').insertAdjacentHTML('beforeend', `<b style="font-size:16px">합계 ${tot > 0 ? '+' : tot < 0 ? '−' : ''}${Math.abs(tot)}점</b>`);
  act($('#act').innerHTML + nextBtn()); return ok;
}
// ── 문제 3: 상대의 노림 ──
async function qThr(l, it, B, my) {
  const p = new Pos(it[3] + ' 0 1'), side = -p.t, m = p.find(it[4]); B.turn(side < 0); B.set(p); say('상대의 수를 보라.', '', 1); act('');
  await wait(900); if (my !== tok) return;
  p.do(m); B.set(p, m); snd('mv'); const base = {[m.f]: 'last', [m.to]: 'last'}; B.mark(base);
  const h = p.pass().free()[0]; say(l.q, `너는 ${col(side)}이다.`);
  const s = await new Promise(r => B.tap(s => { if (p.b[s] * side > 0) r(s); })); if (my !== tok) return; B.tap(null);
  const ok = s === h.s, d = h.m.f !== m.to; snd(ok ? 'ok' : 'no');
  B.mark({...base, ...(ok ? {} : {[s]: 'good'}), [h.s]: ok ? 'bad' : 'miss'}); B.arrows([[h.m.f, h.s]]);
  act(fb(ok, ok ? '맞다.' : `아니다. 상대는 ${name(h.s)} ${jo(kd(p, h.s), '을를')} 노린다.`, `<p>상대 ${jo(kd(p, h.m.f), '이가')} ${jo(kd(p, h.s), '을를')} 잡으려 한다. ${d ? '움직인 말이 아니라 다른 말이 노린다.' : '움직인 말이 직접 노린다.'}</p>`) + nextBtn()); return ok;
}
// 잘못 둔 수에 상대가 할 수 있는 응징
function punish(p, m) {
  p.do(m); let t = '', a = [];
  if (!p.check(-p.t)) { const k = p.mate1(), f = p.free()[0]; if (k) { t = '이 수 뒤에 상대가 바로 체크메이트한다.'; a = [[k.f, k.to]]; } else if (f && f.g - VAL[m.x] >= 2) { t = `상대 ${jo(kd(p, f.m.f), '이가')} 내 ${jo(kd(p, f.s) || '폰', '을를')} 잡는다.`; a = [[f.m.f, f.s]]; } }
  p.undo(); return [t, a];
}
// ── 문제 4: 수 찾기 ──
async function qPz(l, it, B, my) {
  const p = new Pos(it[3] + ' 0 1'), mv = it[4].split(' '), side = -p.t; B.turn(side < 0); B.set(p); say('상대의 수를 보라.', '', 1); act('');
  await wait(700); if (my !== tok) return;
  let m = p.find(mv[0]); p.do(m); B.set(p, m); snd(m.x ? 'cap' : 'mv');
  let last = {[m.f]: 'last', [m.to]: 'last'}, clean = true, tries = 0; const seen = p.copy(), arr = [], hist = [m];
  const ask = () => say(l.q, `${col(side)} 차례다. 너는 ${col(side)}이다.`); ask();
  const tools = (h, off = '') => act((h || '') + `<div class="btns"><button data-a="h" ${off}>힌트</button><button data-a="s" ${off}>답 보기</button></div>`);
  let i = 1;
  while (i < mv.length) {
    const want = p.find(mv[i]); let hint = 0; tools();
    for (;;) {
      const r = await new Promise(res => {
        const last1 = hint ? {...last, [want.f]: 'pick'} : last; // 힌트로 알려 준 말은 계속 표시한다
        for (const b of $$('#act [data-a]')) b.onclick = () => res(b.dataset.a);
        if (l.blind) {
          let f = -1; const q = p.moves(); B.mark(last1);
          B.tap(s => { if (f < 0) { f = s; B.mark({...last, [s]: 'pick'}); } else if (f === s) { f = -1; B.mark(last1); } else { const c = q.filter(x => x.f === f && x.to === s); res(c.find(x => uci(x) === mv[i]) || c[0] || [f, s]); } });
        } else B.move(p, res, last1);
      });
      if (my !== tok) return; B.stop(); B.mark(last);
      if (r === 'h') { clean = false; hint++; B.arrows(hint > 1 ? [...arr, [want.f, want.to, GOLD]] : arr); if (hint > 1) say('화살표대로 두어라.'); else say(`${name(want.f)} ${jo(KO[want.p], '을를')} 써라.`); tools(); continue; }
      if (r === 's') { clean = false; m = want; break; }
      if (Array.isArray(r)) { clean = false; snd('no'); B.arrows(arr); tools(fb(false, '둘 수 없는 수다.', `<p>${p.b[r[0]] * side > 0 ? '그 말은 그 칸으로 갈 수 없다.' : '지금 그 칸에는 네 말이 없다.'} 앞의 수를 다시 생각하라.</p>`)); continue; }
      let good = uci(r) === mv[i]; if (!good) { p.do(r); good = p.mate(); p.undo(); if (good) mv.length = i + 1; }
      if (good) { m = r; break; }
      clean = false; tries++; snd('no');
      const [t, a] = punish(p, r);
      if (!l.blind) { const q = p.copy(); q.do(r); B.set(q, r); await wait(350); if (my !== tok) return; B.arrows(a); const no = fb(false, '다른 수가 더 좋다.', t ? `<p>${t}</p>` : '<p>체크, 잡기, 공격의 순서로 다시 보라.</p>'); tools(no, 'disabled'); await wait(t ? 1300 : 500); if (my !== tok) return; B.back(p); B.set(p); B.arrows(); tools(no); }
      else tools(fb(false, '다른 수가 더 좋다.', '<p>상대의 답까지 다시 읽어라.</p>'));
    }
    for (const u of [0, 1]) { // 내 수, 그다음 상대의 답
      if (u) { i++; if (i >= mv.length) break; await wait(450); if (my !== tok) return; m = p.find(mv[i]); }
      p.do(m); hist.push(m); last = {[m.f]: 'last', [m.to]: 'last'}; snd(m.x ? 'cap' : 'mv');
      if (l.blind) { arr.push([m.f, m.to, u ? RED : BLUE, arr.length + 1]); B.arrows(arr); last = {}; if (u) say(l.q, `상대의 답: ${KO[m.p]} ${name(m.f)} → ${name(m.to)}. 이제 네 차례다.`); }
      else { B.arrows(); B.set(p, m); B.mark(last); ask(); }
    }
    i++;
  }
  B.stop(); snd(clean ? 'ok' : 'mv'); const end = p.mate();
  act(fb(clean ? true : null, clean ? '맞다.' : '끝까지 풀었다. 이 문제는 나중에 다시 나온다.', `<p>${end ? '체크메이트다.' : gain(it, side)}${l.src === '*' && THEME[it[0]] ? ` 주제: ${THEME[it[0]]}` : ''}</p>`) + nextBtn());
  if (l.blind) { await wait(500); if (my !== tok) return; B.arrows(); const q = seen.copy(); for (const x of hist.slice(1)) { q.do(x); B.set(q, x); B.mark({[x.f]: 'last', [x.to]: 'last'}); await wait(620); if (my !== tok) return; } }
  return clean;
}
const THEME = {free: '공짜 말', mate1: '한 수 메이트', back: '뒷줄 메이트', mate2: '두 번에 메이트', long: '다섯 수 읽기'}; for (const l of LESSONS) if (l.g === '전술') THEME[l.id] = l.t;
function gain(it, side) { const f = x => { let s = 0; for (const v of x.b) if (Math.abs(v) < 6) s += Math.sign(v) * VAL[Math.abs(v)]; return s * side; }; const p = new Pos(it[3] + ' 0 1'), a0 = p.copy(), mv = it[4].split(' '); a0.do(a0.find(mv[0])); for (const u of mv) p.do(p.find(u)); const d = f(p) - f(a0); return d > 0 ? `말 점수 ${d}점을 얻었다.` : '좋은 자리를 얻었다.'; }
// ── 문제 5: 상상 체스 ──
const calcN = R => Math.min(5, 2 + Math.floor((R.r - 600) / 115));
async function qCalc(l, it, B, my) {
  const n = calcN(rec(l)), p0 = new Pos(it[3] + ' 0 1'), mv = it[4].split(' ').slice(0, n), p = p0.copy(); B.turn(p0.t > 0); B.set(p0);
  const ms = [], now = {}, start = {}; let caps = 0; // now[칸] = 처음 칸
  for (const u of mv) { const m = p.find(u), o = now[m.f] ?? m.f; ms.push(m); if (m.x) { const s = m.ep ? m.to - 16 * p.t : m.to, d = now[s] ?? s; start[d] = -1; delete now[s]; caps++; } delete now[m.f]; now[m.to] = o; start[o] = m.to; p.do(m); }
  let i = 0;
  const show = () => { const m = ms[i]; B.arrows([[m.f, m.to, m.t0 > 0 ? BLUE : RED, i + 1]]); };
  let t = p0.t; for (const m of ms) { m.t0 = t; t = -t; }
  while (i < n) {
    const m = ms[i]; show(); snd('mv');
    say(`${i + 1}수: ${col(m.t0)} ${KO[m.p]} ${name(m.f)} → ${name(m.to)}${m.x ? `. ${jo(KO[m.x], '을를')} 잡는다` : ''}.`, `모두 ${n}수다. 말은 움직이지 않는다. 머릿속에서 옮겨라.`);
    act(`<div class="btns">${i ? '<button data-a="b">앞의 수</button>' : ''}<button class="go" data-a="f">${i < n - 1 ? '다음 수' : '문제 보기'}</button></div>`);
    const a = await press(); if (my !== tok) return; i += a === 'b' ? -1 : 1;
  }
  B.arrows(); const z = Math.random(), kind = z < .65 ? 'where' : z < .85 ? 'caps' : 'check'; let ok, tx;
  if (kind === 'where') {
    const all = Object.keys(start).map(Number), on = all.filter(k => start[k] >= 0), ks = Math.random() < .75 && on.length ? on : all, k = ks[Math.random() * ks.length | 0], w = start[k], nm = `${col(Math.sign(p0.b[k]))} ${KO[Math.abs(p0.b[k])]}`;
    B.mark({[k]: 'pick'}); say(`노란 칸의 ${jo(nm, '은는')} 지금 어디에 있는가? 그 칸을 눌러라.`, '잡혀서 없으면 아래 단추를 눌러라.');
    act('<div class="btns"><button data-a="x">잡혔다</button></div>');
    const a = await Promise.race([press(), new Promise(r => B.tap(r))]); if (my !== tok) return; B.tap(null);
    ok = a === 'x' ? w === -1 : a === w; tx = w < 0 ? '그 말은 잡혔다.' : `그 말은 ${name(w)}에 있다.`;
  } else if (kind === 'check') {
    say(`${n}수 뒤의 판이다. ${col(p.t)} 킹은 지금 체크를 받는가?`); act('<div class="btns"><button data-a="1">체크다</button><button data-a="0">체크가 아니다</button></div>');
    const a = await press(); if (my !== tok) return; ok = (a === '1') === p.check(); tx = p.check() ? (p.mate() ? '체크메이트다.' : '체크다.') : '체크가 아니다.';
  } else {
    say(`${n}수 동안 잡힌 말은 모두 몇 개인가?`); act(`<div class="btns">${[...Array(n + 1).keys()].map(k => `<button data-a="${k}">${k}개</button>`).join('')}</div>`);
    const a = await press(); if (my !== tok) return; ok = +a === caps; tx = `잡힌 말은 ${caps}개다.`;
  }
  snd(ok ? 'ok' : 'no'); act(fb(ok, ok ? '맞다.' : '아니다.', `<p>${tx} 이제 판에서 확인하라.</p>`)); B.mark();
  const q = p0.copy(); for (const m of ms) { await wait(650); if (my !== tok) return; q.do(m); B.set(q, m); B.mark({[m.f]: 'last', [m.to]: 'last'}); }
  act($('#act').innerHTML + nextBtn()); return ok;
}
// ── 따라 두기 ──
async function line(l, B, my) {
  const p = new Pos(l.fen), mv = l.mv.split(' '), R = rec(l), again = R.s > 0; let bad = 0; B.turn(l.side < 0); B.set(p);
  say(l.d, again ? '이번에는 화살표가 없다.' : '화살표를 보고 따라 두어라.'); act(nextBtn('시작')); await press(); if (my !== tok) return; act('');
  let last = {};
  for (let i = 0; i < mv.length; i++) {
    let m = p.find(mv[i]);
    if (p.t === l.side) {
      say(l.tx[i], again ? '' : '화살표대로 두어라.'); if (!again) B.arrows([[m.f, m.to, GOLD]]);
      for (;;) { const r = await new Promise(res => B.move(p, res, last)); if (my !== tok) return; B.stop(); if (uci(r) === mv[i]) break; bad++; snd('no'); B.set(p); B.arrows([[m.f, m.to, GOLD]]); act(fb(false, '그 수가 아니다.', '<p>화살표를 보라.</p>')); }
      act('');
    } else { await wait(650); if (my !== tok) return; }
    B.arrows(); p.do(m); B.set(p, m); last = {[m.f]: 'last', [m.to]: 'last'}; B.mark(last); snd(m.x ? 'cap' : 'mv');
  }
  await wait(500); if (my !== tok) return; count(me());
  finish(l, again ? (bad ? 2 : 3) : 1, l.end, again ? (bad ? `화살표를 ${bad}번 보았다.` : '화살표 없이 끝까지 두었다.') : '한 번 더 하면 화살표 없이 둔다.');
}

// ── 대국 준비 ──
let SET = {type: 'cpu', side: 1, coach: 0, lvl: 0, odds: 0, weak: 'p2', wc: 3, mid: 0, first: 'p2'};
const seg = (k, v, l, w) => `<div class="seg ${w ? 'w2' : ''}" role="group">${l.map(([a, t]) => `<button data-k="${k}" data-v="${a}" aria-pressed="${String(a) === String(v)}">${t}</button>`).join('')}</div>`;
const COACH = [[3, '묻는다'], [2, '경고만 한다'], [1, '끝난 뒤에만']], LVN = ['', '첫걸음', '새싹', '연습생', '도전', '강함', '아주 강함'];
const CT = {3: '말을 옮길 때마다 코치가 묻는다. 위험한 수도 알려 준다.', 2: '위험한 수를 둘 때만 코치가 알려 준다.', 1: '대국 중에는 조용하다. 대국 뒤에 실수를 보여 준다.'};
function setup() {
  const p = me(), S = SET; S.coach = S.coach || p.coach; S.lvl = S.lvl || p.lvl; if (S.les) S.coach = 3;
  const O = [[0, '없음'], ['n', '나이트'], ['r', '룩'], ['q', '퀸']];
  app.innerHTML = `<main class="scr"><div class="bar"><button data-go="home">홈</button><h1>${S.les ? '확인 대국' : '대국 준비'}</h1></div><div class="pg">
    ${S.les ? `<p>${LES.safe.d} 공짜로 준 말이 3개 이하면 통과한다. 1개 이하면 별이 두 개다. 0개면 별이 세 개다.</p>` : `<div class="fld"><span>상대</span>${seg('type', S.type, [['cpu', '컴퓨터'], ['duo', '둘이서']])}</div>`}
    ${S.type === 'cpu' ? `<div class="fld"><span>컴퓨터의 힘</span>${seg('lvl', S.lvl, [1, 2, 3, 4, 5, 6].map(i => [i, `${i}. ${LVN[i]}`]), 1)}<small>세 판을 이기면 한 단계를 올려라.</small></div>
      <div class="fld"><span>내 색</span>${seg('side', S.side, [[1, '백'], [-1, '흑'], [0, '아무거나']])}</div>
      <div class="fld"><span>시작하는 판</span>${seg('mid', S.mid, [[0, '처음부터'], [1, '복잡한 중반']])}<small>${S.mid ? '실제 대국의 중반에서 시작한다. 말이 26개 이상이다. 두 쪽의 말 점수는 같다.' : '말이 많은 판을 연습하려면 "복잡한 중반"을 골라라.'}</small></div>
      ${S.les ? '' : `<div class="fld"><span>코치</span>${seg('coach', S.coach, COACH)}<small>${CT[S.coach]}</small></div>`}`
    : `<div class="fld"><span>백을 두는 사람</span>${seg('first', S.first, [['p1', esc(D.p.p1.name)], ['p2', esc(D.p.p2.name)]])}</div>
      <div class="fld"><span>도움을 받는 사람</span>${seg('weak', S.weak, [['p1', esc(D.p.p1.name)], ['p2', esc(D.p.p2.name)], ['', '없음']])}<small>이 사람은 코치의 도움을 받는다. 상대는 말을 덜고 시작한다.</small></div>
      ${S.weak ? `<div class="fld"><span>받는 도움</span>${seg('wc', S.wc, COACH)}<small>${CT[S.wc]}</small></div><div class="fld"><span>상대가 덜어 내는 말</span>${seg('odds', S.odds, O)}<small>차이가 크면 큰 말을 덜어라. 도움을 받는 사람이 두 판을 이어서 이기면 한 단계 작은 말로 바꾸어라.</small></div>` : ''}`}
    <button class="go" style="min-height:56px;font-size:18px" id="st">대국 시작</button></div></main>`;
  for (const b of $$('.seg button')) b.onclick = () => { const v = b.dataset.v; S[b.dataset.k] = /^-?\d$/.test(v) ? +v : v; if (b.dataset.k === 'type') S.les = null; const y = scrollY; setup(); scrollTo(0, y); };
  $('#st').onclick = async e => {
    if (!S.les && live() && !sure(e.currentTarget, '두던 판을 버리고 시작한다')) return;
    let start = START;
    if (S.type === 'cpu') { p.lvl = S.lvl; if (!S.les) p.coach = S.coach; const side = S.side || (Math.random() < .5 ? 1 : -1); const les = S.les;
      if (S.mid) { try { await load(); } catch (e) { $('#st').textContent = '문제를 불러오지 못했다. 다시 눌러라.'; return; } const c = BY.mid.filter(x => (x[3].split(' ')[1] === 'w') === (side > 0)); start = c[Math.random() * c.length | 0][3]; }
      S.les = null; S.coach = 0; return begin({type: 'cpu', start, side, lvl: S.lvl, coach: {[side]: les ? 3 : p.coach, [-side]: 0}, who: {[side]: D.cur}, les}); }
    const sec = S.first === 'p1' ? 'p2' : 'p1', who = {1: S.first, [-1]: sec}, ws = S.weak ? (who[1] === S.weak ? 1 : -1) : 0;
    if (ws && S.odds) { const q = new Pos(), at = {n: 1, r: 0, q: 3}[S.odds] + (ws > 0 ? 112 : 0); q.b[at] = 0; if (S.odds === 'r') q.c &= ws > 0 ? ~8 : ~2; start = q.fen(); }
    begin({type: 'duo', start, side: 0, lvl: 0, coach: {1: ws === 1 ? S.wc : 1, [-1]: ws === -1 ? S.wc : 1}, who});
  };
}

// ── 대국 ──
let G, P, B; // 대국 기록, 현재 판, 체스판
function begin(o) { const k = o.les ? 'task' : 'game'; me()[k] = {...o, mv: [], ev: [], ask: 0, askOk: 0, done: null, d: today()}; save(); (LES[o.les]?.k === 'end' ? swap : go)(k); }
// 설정 없이 바로 시작한다
function quick(lvl, side = 1, coach = {[side]: 1, [-side]: 0}) { me().lvl = lvl; SET.lvl = 0; begin({type: 'cpu', start: START, side, lvl, coach, who: {[side]: D.cur}}); }
function resume() {
  G = me()[view]; if (!G) return swap('home'); if (G.done) return swap(view === 'game' ? 'review' : G.les === 'safe' ? 'retask' : 'home');
  P = new Pos(G.start); for (const u of G.mv) P.do(P.find(u));
  const l = LES[G.les]; B = frame(l ? l.t : G.type === 'duo' ? '둘이서 대국' : `컴퓨터 ${G.lvl}. ${LVN[G.lvl]}`, 0);
  B.turn(G.type === 'duo' ? !G.fix && P.t < 0 : G.side < 0); B.set(P); zone = false; turn();
}
let zone = false, eye = -1, tip = null;
const lastMark = () => { const u = G.mv[G.mv.length - 1], o = u ? {[sq(u)]: 'last', [sq(u.slice(2))]: 'last'} : {}; if (P.check()) o[P.k[P.t]] = 'chk'; return o; };
const base = () => { const o = lastMark(); if (zone) for (let s = 0; s < 128; s++) if (!(s & 136) && P.hit(s, -P.t)) o[s] = (o[s] ? o[s] + ' ' : '') + 'zone'; return o; };
function lost() { // 잡힌 말
  const c = {1: [], [-1]: []}; let t = P.h.length % 2 ? -P.t : P.t, d = 0; for (const [m] of P.h) { t = -t; if (m.x) c[t].push(m.x * t); } for (const k in c) c[k].sort((a, b) => Math.abs(b) - Math.abs(a)); for (const v of P.b) if (Math.abs(v) < 6) d += Math.sign(v) * VAL[Math.abs(v)];
  const h = t => `<span class="capd">${c[t].map(pc).join('')}</span>`; return `<div class="cnt"><span>${h(1)}${h(-1)}</span><span>말 점수: ${d === 0 ? '같다' : `${col(d)} +${Math.abs(d)}`}</span></div>`;
}
function log() { // 둔 수의 목록
  if (!G.mv.length) return '';
  const q = new Pos(G.start), o = q.t < 0 ? ['<span></span>'] : [];
  for (const u of G.mv) {
    const m = q.find(u), t = q.t; q.do(m); const c = q.check() ? (q.moves().length ? '+' : '#') : '';
    o.push(`<span role="img" aria-label="${col(t)} ${m.cs ? '캐슬링' : `${KO[m.p]} ${name(m.to)}`}">${m.cs ? '캐슬링' : `${pc(m.p * t)}${m.x ? '×' : ''}${name(m.to)}${m.pr ? pc(m.pr * t) : ''}`}${c}</span>`);
  }
  let h = ''; for (let i = 0; i < o.length; i += 2) h += `<li><i>${i / 2 + 1}</i>${o[i]}${o[i + 1] || ''}</li>`;
  return `<ol class="log" tabindex="0" aria-label="둔 수">${h}</ol>`;
}
async function turn() {
  eye = -1; tip = null;
  const my = tok, end = P.over(), l = LES[G.les];
  if (end) return over(end);
  if (l && l.promo) { const q = P.b.indexOf(5), t = P.t; if (q >= 0 && t < 0 && !P.moves(true).some(m => m.to === q)) return over('promo'); }
  if (l && l.k === 'end' && G.mv.length >= 100) return over('long');
  const t0 = Date.now(), seen = {}, kf = q => q.fen().split(' ').slice(0, 4).join(' '), q = new Pos(G.start); seen[kf(q)] = 1; for (const u of G.mv) { q.do(q.find(u)); const k = kf(q); seen[k] = (seen[k] || 0) + 1; }
  if (seen[kf(P)] >= 3) return over('rep');
  const human = G.type === 'duo' || P.t === G.side, me1 = G.type === 'duo' ? `${esc(D.p[G.who[P.t]].name)}의 차례다. ${col(P.t)}을 둔다.` : `네 차례다. 너는 ${col(G.side)}이다.`;
  if (G.type === 'duo') { const f = !G.fix && P.t < 0; if (B.flip !== f) { await wait(500); if (my !== tok) return; B.turn(f); } }
  B.mark(human ? base() : lastMark()); B.arrows();
  const chk = P.check(), eg = l && l.k === 'end'; // 평범한 차례 안내는 매번 읽지 않는다
  say(human ? (chk ? `체크다. ${me1}` : me1) : '컴퓨터가 생각한다.', human ? (chk ? '킹을 구하라. 피하기, 막기, 잡기가 있다.' : l && l.k === 'end' ? l.d : '상대의 노림을 먼저 찾아라. 그다음 네 수를 찾아라.') : '', !human || !(chk || eg || G.mv.length < 2));
  if (human && !chk && !eg) hs = ['', ''];
  tools();
  if (human) return B.move(P, m => human1(m, my), base());
  B.stop();
  const u = await engine(P.fen(), G.lvl, seen); await wait(Math.max(0, 500 - (Date.now() - t0))); if (my !== tok) return;
  commit(P.find(u)); turn();
}
function tools() {
  const n = G.type === 'duo' ? 1 : P.t === G.side ? 2 : 1, cpu = G.type === 'cpu' && P.t !== G.side, off = cpu ? 'disabled' : '';
  act(lost() + `<div class="btns tri"><button data-a="u" ${G.mv.length < n || cpu ? 'disabled' : ''}>무르기</button>${G.les ? '' : `<button data-a="i" ${off}>힌트</button>`}<button data-a="t">${G.type === 'duo' ? (G.fix ? '판 돌리기' : '판 고정') : '판 뒤집기'}</button><button data-a="v" ${off}>한 말씩 보기</button><button data-a="z" ${off} aria-pressed="${zone}">${zone ? '공격 칸 끄기' : '상대 공격 칸'}</button><button data-a="q">그만두기</button></div>` + log());
  const lg = $('.log'); if (lg) lg.scrollTop = lg.scrollHeight;
  // 힌트: 처음에는 쓸 말만, 한 번 더 누르면 갈 칸까지 알려 준다
  if (!G.les) $('[data-a=i]').onclick = async e => {
    const b = e.currentTarget, v = B.mover, my = tok; if (!v) return;
    if (tip) { b.disabled = true; B.arrows([[tip.f, tip.to, GOLD]]); say('화살표대로 두어라.', '왜 좋은 수인지 생각하라.'); return; }
    b.disabled = true; b.textContent = '찾는 중'; const u = await engine(P.fen(), 6, null); if (my !== tok || B.mover !== v) return;
    tip = P.find(u); G.tips = (G.tips || 0) + 1; save(); b.disabled = false; b.textContent = '힌트 더 보기';
    B.sel = -1; v.base = {...lastMark(), [tip.f]: 'pick'}; B.mark(v.base); B.arrows(); say(`${name(tip.f)} ${jo(KO[tip.p], '을를')} 써라.`, '어디로 갈지 스스로 찾아라. 단추를 다시 누르면 화살표가 나온다.');
  };
  $('[data-a=t]').onclick = () => {
    if (G.type === 'duo') { G.fix = !G.fix; save(); tok++; turn(); return; }
    B.turn(!B.flip); B.sel = -1; B.mark(B.mover ? B.mover.base : lastMark());
  };
  $('[data-a=u]').onclick = () => { let k = n; while (k--) { const m = P.h[P.h.length - 1][0]; P.undo(); G.mv.pop(); B.back(P, m); } G.ev = G.ev.filter(e => e.n < G.mv.length); save(); tok++; turn(); };
  $('[data-a=z]').onclick = () => { zone = !zone; tok++; turn(); };
  $('[data-a=v]').onclick = () => {
    const l = enemies(P, -P.t), v = B.mover; if (!v) return; eye++; B.sel = -1;
    if (eye >= l.length) { eye = -1; v.base = base(); B.mark(v.base); B.arrows(); say('모두 보았다. 이제 네 수를 찾아라.'); return; }
    const x = l[eye], o = {}; for (let s = 0; s < 128; s++) if (!(s & 136) && P.b[s] * P.t >= 0 && x.s.some(f => P.sees(f, s))) o[s] = 'zone'; for (const s of x.s) o[s] = 'pick';
    v.base = o; B.mark(o); B.arrows(x.a); const w = uniq(x.a.map(a => a[1])).map(s => `${name(s)} ${kd(P, s)}`);
    say(`${eye + 1}/${l.length}. 상대 ${x.k === 1 ? '폰들' : `${name(x.s[0])} ${KO[x.k]}`}: ${w.length ? w.join(', ') + ' 공격' : '공격하는 말이 없다.'}`, '단추를 다시 누르면 다음 말을 본다.');
  };
  $('[data-a=q]').onclick = async e => { if (sure(e.currentTarget, '정말 그만둔다')) { tok++; over('quit'); } };
}
function commit(m) { P.do(m); G.mv.push(uci(m)); B.arrows(); B.set(P, m); B.mark(lastMark()); snd(m.x ? 'cap' : 'mv'); save(); }

// 사람의 수를 검사한다
async function human1(m, my) {
  if (my !== tok) return; B.stop(); const side = P.t, c = G.coach[side], end = LES[G.les]?.k === 'end';
  const L = P.loss(m); let min = L.n; if (L.n >= 2) for (const x of P.moves()) { min = Math.min(min, P.loss(x).n); if (min < 2) break; }
  P.do(m); const win = P.mate(), k1 = win ? null : P.mate1(), hit = win ? [] : [...new Set(P.moves(true).filter(x => x.to === m.to).map(x => x.f))], pin = P.hitters(m.to, P.t); const stale = !win && P.over() === 'stale'; P.undo();
  const danger = !win && L.n >= 2 && L.n - min >= 1; let k2 = null; if (k1) k2 = P.moves().some(x => { P.do(x); const r = !P.mate1(); P.undo(); return r; });
  const q = P.copy(); q.do(m);
  const undo = () => { B.arrows(); B.back(P, m); tok++; turn(); };
  if (c >= 2 && !win) {
    if (c === 3 && m.p !== 6 && !end && (hit.length || G.ask < 3 || Math.random() < .45)) {
      B.set(q, m); const mk = {[m.f]: 'last', [m.to]: 'pick'}, sel = new Set(); B.mark(mk);
      say(`확인하라. ${name(m.to)}에서 내 ${jo(KO[m.pr || m.p], '을를')} 잡을 수 있는 상대 말을 모두 눌러라.`, '없으면 아래 단추를 눌러라.');
      const lab = () => { const b = $('[data-a=k]'); b.textContent = sel.size ? `이 말이다 (${sel.size})` : '없다'; const o = {...mk}; for (const s of sel) o[s] = 'selp'; B.mark(o); };
      act('<div class="btns"><button data-a="b">다시 두기</button><button class="go" data-a="k">없다</button></div>');
      B.tap(s => { if (q.b[s] * side >= 0) return; sel.has(s) ? sel.delete(s) : sel.add(s); lab(); });
      const a = await press(); if (my !== tok) return; B.tap(null); if (a === 'b') return undo();
      const ok = hit.every(s => sel.has(s)) && [...sel].every(s => pin.includes(s)), w = D.p[G.who[side]];
      G.ask++; if (ok) G.askOk++; w.ask.push(ok ? 1 : 0); w.ask = w.ask.slice(-40); snd(ok ? 'ok' : 'no');
      const o = {...mk}; for (const s of hit) o[s] = sel.has(s) ? 'bad' : 'miss'; for (const s of sel) if (!pin.includes(s)) o[s] = 'good'; B.mark(o); B.arrows(hit.map(s => [s, m.to]));
      if (!danger && !(k1 && k2)) {
        if (ok) { say(hit.length ? '맞다. 공격받지만 손해는 없다.' : '맞다. 이 칸은 안전하다.'); act(''); await wait(hit.length ? 1100 : 550); if (my !== tok) return; }
        else {
          say(hit.length ? `놓친 말이 있다. ${hit.map(s => `${name(s)} ${kd(q, s)}`).join(', ')}.` : '이 칸을 공격하는 말은 없다.', hit.length ? '그래도 교환은 손해가 아니다.' : '파란 말은 이 칸으로 올 수 없다.');
          act('<div class="btns"><button data-a="b">다시 두기</button><button class="go" data-a="k">이 수로 둔다</button></div>'); const a2 = await press(); if (my !== tok) return; if (a2 === 'b') return undo();
        }
        B.back(P, m); return done1(m, side, false, L);
      }
    }
    if (danger || (k1 && k2) || (stale && end)) {
      B.set(q, m); const f = L.by, here = f && f.s === m.to; B.mark({[m.f]: 'last', [m.to]: 'pick', ...(danger && !here ? {[f.s]: 'bad'} : {})}); snd('no');
      B.arrows(k1 && k2 ? [[k1.f, k1.to]] : danger ? [[f.m.f, f.s]] : []);
      say(k1 && k2 ? '위험하다. 상대가 바로 체크메이트할 수 있다.' : danger ? `위험하다. 상대 ${jo(kd(q, f.m.f), '이가')} 내 ${jo(kd(q, f.s) || '폰', '을를')} 잡는다.` : '이 수를 두면 스테일메이트다. 비긴다.', danger && !(k1 && k2) ? (here ? `${L.n}점을 잃는다.` : `옮긴 말이 아니라 다른 말이 위험하다. ${L.n}점을 잃는다.`) : '');
      act('<div class="btns"><button class="go" data-a="b">다시 생각하기</button><button data-a="k">그래도 둔다</button></div>'); const a = await press(); if (my !== tok) return; if (a === 'b') return undo(); B.back(P, m);
    }
  }
  done1(m, side, danger || (k1 && k2), L);
}
function done1(m, side, bad, L) {
  // 복기 자료: 공짜로 준 말, 놓친 공짜 말
  if (LES[G.les]?.k !== 'end') {
    if (bad) G.ev.push({n: G.mv.length, k: 'gave', w: side, a: L.n >= 2 && L.by ? uci(L.by.m) : null, v: L.n >= 2 && L.by ? Math.abs((L.by.s === m.to ? (m.pr || m.p) : P.b[L.by.s])) || 1 : 0});
    else { const f = P.free()[0], g = m.x ? P.trade(m) : 0; P.do(m); const win = P.mate(); P.undo(); if (f && f.g >= 2 && g < f.g - 1 && !win) G.ev.push({n: G.mv.length, k: 'miss', w: side, a: uci(f.m), v: f.m.x}); }
  }
  commit(m); turn();
}
function over(r) {
  const p = me(), l = LES[G.les], mover = -P.t; G.done = r; B.stop(); B.arrows();
  const human = G.side || 0, win = r === 'mate' ? mover : r === 'promo' ? 1 : 0, mine = human && win === human;
  const gave = s => G.ev.filter(e => e.k === 'gave' && e.w === s).length, miss = s => G.ev.filter(e => e.k === 'miss' && e.w === s).length, half = Math.floor(G.mv.length / 2);
  if (!l || l.k !== 'end') if (G.mv.length >= 10) for (const s of [1, -1]) if (G.who[s]) { const w = D.p[G.who[s]]; w.games.push({d: G.d, t: G.type, lvl: G.lvl, r: r === 'mate' ? (win === s ? 1 : -1) : 0, g: gave(s), m: miss(s), n: half}); w.games = w.games.slice(-30); count(w); if (w !== p) save(G.who[s]); }
  if (!l && human && r !== 'quit') { const w = p.win[G.lvl] = p.win[G.lvl] || [0, 0, 0]; w[mine ? 0 : r === 'mate' ? 2 : 1]++; }
  save();
  const T = {mate: G.type === 'duo' ? `체크메이트다. ${esc(D.p[G.who[win || 1]].name)}의 승리다.` : mine ? '체크메이트다. 네가 이겼다.' : '체크메이트다. 이번에는 컴퓨터가 이겼다.', stale: '스테일메이트다. 체크가 아닌데 둘 수가 없다. 비겼다.', few: '말이 부족하다. 비겼다.', rep: '같은 판이 세 번 나왔다. 비겼다.', 50: '50수 동안 변화가 없다. 비겼다.', quit: '대국을 그만두었다.', promo: '폰이 퀸이 되었다. 성공했다.', long: '50번을 두었다. 여기서 멈춘다.'}[r];
  $('.bar h1').textContent = '대국 끝';
  if (l && l.k === 'end') { const ok = r === 'promo' || (r === 'mate' && mine), n = Math.ceil(G.mv.length / 2); if (l.promo && r === 'mate') return finish(l, 3, T, ''); return finish(l, !ok ? 0 : n <= l.par ? 3 : n <= l.par * 1.6 ? 2 : 1, T, ok ? `${n}번 만에 끝냈다. ${l.par}번 안에 끝내면 별이 세 개다.` : '다시 하라. 상대 킹의 칸을 천천히 줄여라.'); }
  if (!l) snd(mine || (G.type === 'duo' && r === 'mate') ? 'win' : 'mv');
  if (l && l.id === 'safe') {
    const g = gave(human), full = half >= 15 || r === 'mate';
    finish(l, !full ? 0 : g === 0 ? 3 : g <= 1 ? 2 : g <= 3 ? 1 : 0, T, full ? `공짜로 준 말은 ${g}개다. 질문 ${G.ask}개 중 ${G.askOk}개를 맞혔다.` : '15수 이상 두어야 통과한다.');
    $('.btns').insertAdjacentHTML('afterbegin', '<button data-go="retask">복기</button>'); return;
  }
  const a = p.ask.slice(-20), good = human && G.coach[human] === 3 && a.length >= 15 && a.filter(Boolean).length / a.length >= .85;
  say(T, good ? '질문의 정답률이 85%를 넘었다. 다음 대국에서는 코치를 "경고만 한다"로 바꾸어라.' : '');
  const box = s => `<p><b style="font-size:16px">${G.type === 'duo' ? esc(D.p[G.who[s]].name) : '내 기록'}</b> 공짜로 준 말 ${gave(s)}개, 놓친 공짜 말 ${miss(s)}개${human && G.tips ? `, 힌트 ${G.tips}번` : ''}</p>`;
  const up = mine && G.lvl < 6 && p.win[G.lvl][0] >= 3 ? G.lvl + 1 : 0;
  act(`<div class="fb nt" data-mute>${G.type === 'duo' ? box(1) + box(-1) : box(human)}</div><div class="btns"><button ${up ? '' : 'class="go"'} data-go="review">복기</button>${human && G.start === START ? '<button data-again="1">한 판 더</button>' : '<button data-go="play">다시 두기</button>'}${up ? `<button class="go" data-q="${up}">다음 상대: ${up}. ${LVN[up]}</button>` : ''}</div>`);
}
// ── 복기 ──
function review() {
  G = me()[view === 'retask' ? 'task' : 'game']; if (!G || !G.done) return swap('home');
  const S = [new Pos(G.start).fen()], q = new Pos(G.start), M = []; for (const u of G.mv) { const m = q.find(u); M.push(m); q.do(m); S.push(q.fen()); }
  B = frame('복기', 0); B.turn(G.side < 0); const st0 = new Pos(G.start).t;
  const at = e => e.k === 'gave' ? e.n + 1 : e.n; let i = G.ev.length ? at(G.ev[0]) : 0; // i: 보고 있는 판. 내준 말은 둔 뒤의 판에서, 놓친 말은 두기 전의 판에서 보인다.
  const who = e => G.type === 'duo' ? esc(D.p[G.who[e.w]].name) + ': ' : '', no = n => Math.floor((n + (st0 < 0)) / 2) + 1;
  const show = () => {
    const E = G.ev.filter(e => at(e) === i), p = new Pos(S[i]), m = M[i - 1]; B.set(p, m && B.k === i - 1 ? m : null); B.k = i;
    B.mark(m ? {[m.f]: 'last', [m.to]: 'last'} : {}); B.arrows(E.filter(e => e.a).map(e => [sq(e.a), sq(e.a.slice(2)), e.k === 'gave' ? RED : BLUE]));
    const tell = e => e.k === 'gave' ? (e.v ? `${who(e)}이 수로 ${jo(KO[e.v], '을를')} 내주었다.` : `${who(e)}이 수로 체크메이트를 허락했다.`) : `${who(e)}공짜 ${jo(KO[e.v], '을를')} 놓쳤다.`, e = E[0];
    if (e) say(tell(e), E[1] ? tell(E[1]) : e.k === 'gave' ? `${no(e.n)}번째 수다. 더 안전한 칸은 어디인가?` : `${no(e.n)}번째 수다. 화살표대로 잡을 수 있었다.`);
    else say(i ? `${no(i - 1)}번째 수, ${col(i % 2 ? st0 : -st0)} ${KO[M[i - 1].p]} ${name(M[i - 1].f)} → ${name(M[i - 1].to)}` : '시작 판이다.', G.ev.length ? '' : '공짜로 준 말이 없다.');
    act(`<div class="btns"><button data-a="b" ${i ? '' : 'disabled'}>앞의 수</button><button data-a="f" ${i < M.length ? '' : 'disabled'}>다음 수</button></div>${G.ev.length ? `<div class="evs">${G.ev.map((x, j) => `<button data-e="${j}" aria-current="${at(x) === i}">${no(x.n)}번째 수. ${who(x)}${x.k === 'gave' ? (x.v ? `${jo(KO[x.v], '을를')} 내주었다` : '메이트를 허락했다') : `공짜 ${jo(KO[x.v], '을를')} 놓쳤다`}</button>`).join('')}</div>` : ''}`);
    $('[data-a=b]').onclick = () => { i--; show(); }; $('[data-a=f]').onclick = () => { i++; show(); };
    for (const b of $$('[data-e]')) b.onclick = () => { i = at(G.ev[+b.dataset.e]); show(); };
  };
  show();
}

// ── 설정과 기록 ──
function family() {
  const kid = k => {
    const p = D.p[k], a = p.ask.slice(-30), g = p.games.slice(-5), td = p.days[today()] || 0;
    return `<section class="kid"><label class="fld"><span>이름</span><input type="text" id="nm-${k}" maxlength="10" value="${esc(p.name)}" autocomplete="off"></label>
    <div class="num"><div><b>${a.length ? Math.round(a.filter(Boolean).length / a.length * 100) + '%' : '없음'}</b><span>안전 질문 정답률 (최근 ${a.length}개)</span></div><div><b>${g.length ? g.map(x => x.g).join(' ') : '없음'}</b><span>공짜로 준 말 (최근 ${g.length}판)</span></div><div><b>${td}</b><span>오늘 푼 문제와 대국</span></div></div>
    <div class="fld"><span>수업 열기</span><div class="seg"><button data-o="${k}" data-v="0" aria-pressed="${!p.open}">순서대로</button><button data-o="${k}" data-v="1" aria-pressed="${!!p.open}">모두 열기</button></div><small>이미 잘 두는 학생은 모두 열어라.</small></div>
    <div class="btns"><button data-r="${k}">이 학생의 기록 지우기</button></div></section>`;
  };
  app.innerHTML = `<main class="scr"><div class="bar"><button data-go="home">홈</button><h1>설정·기록</h1></div><div class="pg">${kid('p1')}${kid('p2')}
    <section class="kid"><div class="fld"><span>소리</span><div class="seg"><button data-s="1" aria-pressed="${!!D.snd}">켜기</button><button data-s="0" aria-pressed="${!D.snd}">끄기</button></div></div>
    <div class="fld"><span>설명 읽어 주기</span><div class="seg">${[[2, '보통'], [1, '천천히'], [0, '끄기']].map(([v, t]) => `<button data-t="${v}" aria-pressed="${D.tts === v}">${t}</button>`).join('')}</div><small>${canHear() ? '수업 설명, 답, 코치의 말을 소리로 읽는다. 꺼도 스피커 단추를 누르면 읽는다.' : '이 기기에 한국어 음성이 없다. 기기의 음성 설정에서 한국어를 추가하라.'}</small></div>
    <p><small style="color:var(--mute);font-size:14px">${db ? '기록은 계정에 저장된다. 다른 기기에서도 이어진다.' : '기록은 이 기기의 브라우저에만 저장된다.'}</small></p></section></div></main>`;
  for (const k of ['p1', 'p2']) $('#nm-' + k).oninput = e => { D.p[k].name = e.target.value.trim() || (k === 'p1' ? '첫째' : '둘째'); save(k); };
  for (const b of $$('[data-o]')) b.onclick = () => { D.p[b.dataset.o].open = +b.dataset.v; save(b.dataset.o); const y = scrollY; family(); scrollTo(0, y); };
  for (const b of $$('[data-s]')) b.onclick = () => { D.snd = +b.dataset.s; local(); snd('ok'); const y = scrollY; family(); scrollTo(0, y); };
  for (const b of $$('[data-t]')) b.onclick = () => { D.tts = +b.dataset.t; local(); hush(); const y = scrollY; family(); scrollTo(0, y); if (D.tts) hear('이 빠르기로 읽는다.'); };
  for (const b of $$('[data-r]')) b.onclick = () => { const k = b.dataset.r; if (!sure(b, '정말 지운다. 되돌릴 수 없다.')) return; D.p[k] = {...blank(D.p[k].name), open: D.p[k].open}; save(k); family(); };
}

async function load() {
  if (PZ) return; const r = await fetch('puzzles.json'); if (!r.ok) throw 0; PZ = await r.json(); BY = {}; for (const x of PZ) (BY[x[0]] = BY[x[0]] || []).push(x);
}
route(); load().then(() => { if (view === 'home') home(); }).catch(() => {});
}
