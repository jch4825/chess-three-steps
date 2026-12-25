// 체스 규칙 + 교환 계산 + 컴퓨터 상대. 페이지와 Web Worker가 같은 파일을 쓴다.
// 칸 번호는 0x88 방식이다: a1=0, h1=7, a8=112. 백 말은 양수, 흑 말은 음수다.
var Chess = (() => {
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const CH = '.PNBRQK', VAL = [0, 1, 3, 3, 5, 9, 100];
  const DN = [31, 33, 14, 18, -31, -33, -14, -18], DB = [15, 17, -15, -17], DR = [16, -16, 1, -1], DQ = DB.concat(DR);
  const DIR = [null, null, DN, DB, DR, DQ, DQ];
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const name = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
  const sq = n => n.charCodeAt(0) - 97 + (n.charCodeAt(1) - 49) * 16;
  const RIGHT = {4: 3, 0: 2, 7: 1, 116: 12, 112: 8, 119: 4}; // 캐슬링 권리 비트: K=1 Q=2 k=4 q=8

  class Pos {
    constructor(fen = START) {
      this.b = new Int8Array(128); this.h = [];
      const [bd, t, c, e, hm, fm] = fen.trim().split(/\s+/);
      let r = 7, f = 0;
      for (const x of bd) {
        if (x === '/') { r--; f = 0; } else if (x > '0' && x < '9') f += +x;
        else { const u = x.toUpperCase(), v = CH.indexOf(u); this.b[r * 16 + f++] = x === u ? v : -v; }
      }
      this.t = t === 'b' ? -1 : 1;
      this.c = 0; for (const x of c || '-') this.c |= {K: 1, Q: 2, k: 4, q: 8}[x] || 0;
      this.e = e && e !== '-' ? sq(e) : -1;
      this.hm = +hm || 0; this.fm = +fm || 1;
      this.k = {1: this.b.indexOf(K), [-1]: this.b.indexOf(-K)};
    }
    fen() {
      let s = '';
      for (let r = 7; r >= 0; r--) {
        let n = 0;
        for (let f = 0; f < 8; f++) {
          const p = this.b[r * 16 + f];
          if (!p) n++; else { if (n) s += n; n = 0; s += p > 0 ? CH[p] : CH[-p].toLowerCase(); }
        }
        if (n) s += n; if (r) s += '/';
      }
      const c = 'KQkq'.split('').filter((_, i) => this.c >> i & 1).join('') || '-';
      return `${s} ${this.t > 0 ? 'w' : 'b'} ${c} ${this.e >= 0 ? name(this.e) : '-'} ${this.hm} ${this.fm}`;
    }
    copy() { return new Pos(this.fen()); }
    // s 칸을 side 쪽 말이 공격하는가
    hit(s, side) {
      const b = this.b;
      for (const d of [15, 17]) { const a = s - d * side; if (!(a & 136) && b[a] === P * side) return true; }
      for (const d of DN) { const a = s + d; if (!(a & 136) && b[a] === N * side) return true; }
      for (let i = 0; i < 8; i++) {
        const d = DQ[i]; let a = s + d, n = 1;
        while (!(a & 136)) {
          const p = b[a] * side;
          if (p) { if (p === Q || (p === K && n === 1) || p === (i < 4 ? B : R)) return true; break; }
          a += d; n++;
        }
      }
      return false;
    }
    // s 칸을 공격하는 side 쪽 말의 칸 목록
    hitters(s, side) {
      const out = [];
      for (let a = 0; a < 128; a++) if (!(a & 136) && this.b[a] * side > 0 && this.sees(a, s)) out.push(a);
      return out;
    }
    // a 칸의 말이 s 칸을 공격하는가
    sees(a, s) {
      const p = this.b[a], side = p > 0 ? 1 : -1, v = p * side;
      if (!p || a === s) return false;
      if (v === P) return s - a === 15 * side || s - a === 17 * side;
      for (const d of DIR[v]) {
        let x = a + d;
        while (!(x & 136)) { if (x === s) return true; if (this.b[x] || v === N || v === K) break; x += d; }
      }
      return false;
    }
    check(side = this.t) { return this.hit(this.k[side], -side); }
    pseudo(capOnly) {
      const b = this.b, t = this.t, out = [];
      const add = (f, to, x) => out.push({f, to, p: b[f] * t, x: x || Math.abs(b[to]), pr: 0});
      for (let f = 0; f < 128; f++) {
        if (f & 136) { f += 7; continue; }
        const v = b[f] * t; if (v <= 0) continue;
        if (v === P) {
          const last = t > 0 ? 7 : 0, home = t > 0 ? 1 : 6;
          const put = (to, x) => {
            if (to >> 4 === last) for (const pr of [Q, N, R, B]) out.push({f, to, p: P, x, pr}); else out.push({f, to, p: P, x, pr: 0});
          };
          const a = f + 16 * t;
          if (!(a & 136) && !b[a]) {
            if (!capOnly || a >> 4 === last) put(a, 0);
            if (!capOnly && f >> 4 === home && !b[a + 16 * t]) add(f, a + 16 * t);
          }
          for (const d of [15, 17]) {
            const c = f + d * t; if (c & 136) continue;
            if (b[c] * t < 0) put(c, Math.abs(b[c])); else if (c === this.e) out.push({f, to: c, p: P, x: P, pr: 0, ep: 1});
          }
          continue;
        }
        for (const d of DIR[v]) {
          let a = f + d;
          while (!(a & 136)) {
            const q = b[a] * t;
            if (q > 0) break;
            if (q < 0 || !capOnly) add(f, a);
            if (q || v === N || v === K) break;
            a += d;
          }
        }
      }
      if (!capOnly && !this.check()) {
        const h = t > 0 ? 4 : 116, c = t > 0 ? this.c : this.c >> 2;
        if (b[h] === K * t) {
          if (c & 1 && b[h + 3] === R * t && !b[h + 1] && !b[h + 2] && !this.hit(h + 1, -t)) out.push({f: h, to: h + 2, p: K, x: 0, pr: 0, cs: 1});
          if (c & 2 && b[h - 4] === R * t && !b[h - 1] && !b[h - 2] && !b[h - 3] && !this.hit(h - 1, -t)) out.push({f: h, to: h - 2, p: K, x: 0, pr: 0, cs: 2});
        }
      }
      return out;
    }
    do(m) {
      const b = this.b, t = this.t;
      this.h.push([m, b[m.to], this.c, this.e, this.hm]);
      b[m.to] = m.pr ? m.pr * t : b[m.f]; b[m.f] = 0;
      if (m.ep) b[m.to - 16 * t] = 0;
      if (m.cs === 1) { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = 0; }
      if (m.cs === 2) { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = 0; }
      if (m.p === K) this.k[t] = m.to;
      if (this.c) this.c &= ~((RIGHT[m.f] || 0) | (RIGHT[m.to] || 0));
      this.e = m.p === P && Math.abs(m.to - m.f) === 32 ? (m.f + m.to) / 2 : -1;
      this.hm = m.p === P || m.x ? 0 : this.hm + 1;
      if (t < 0) this.fm++;
      this.t = -t;
    }
    undo() {
      const [m, cap, c, e, hm] = this.h.pop(), b = this.b, t = this.t = -this.t;
      b[m.f] = m.p * t; b[m.to] = m.ep ? 0 : cap;
      if (m.ep) b[m.to - 16 * t] = -P * t;
      if (m.cs === 1) { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = 0; }
      if (m.cs === 2) { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = 0; }
      if (m.p === K) this.k[t] = m.f;
      this.c = c; this.e = e; this.hm = hm; if (t < 0) this.fm--;
    }
    ok(m) { const t = this.t; this.do(m); const r = !this.check(t); this.undo(); return r; }
    moves(capOnly) { return this.pseudo(capOnly).filter(m => this.ok(m)); }
    find(u) { // 'e2e4', 'e7e8q'
      const f = sq(u), to = sq(u.slice(2)), pr = u[4] ? CH.indexOf(u[4].toUpperCase()) : 0;
      return this.moves().find(m => m.f === f && m.to === to && m.pr === pr);
    }
    mate() { return this.check() && !this.moves().length; }
    // 판이 끝났는가: '' | 'mate' | 'stale' | 'few' | '50'
    over() {
      if (!this.moves().length) return this.check() ? 'mate' : 'stale';
      if (this.hm >= 100) return '50';
      let minor = 0;
      for (let a = 0; a < 128; a++) if (!(a & 136)) { const v = Math.abs(this.b[a]); if (v === P || v === R || v === Q) return ''; if (v === N || v === B) minor++; }
      return minor < 2 ? 'few' : '';
    }
    // 상대 차례로 넘긴 판(내 말 중 무엇이 잡히는지 볼 때 쓴다)
    pass() { const q = this.copy(); q.t = -q.t; q.e = -1; return q; }
    // s 칸에서 둘 차례인 쪽이 얻는 점수(가장 싼 말로 잡고, 손해면 멈춘다)
    swap(s) {
      let best = null;
      for (const m of this.pseudo(true)) if (m.to === s && m.x && (!best || VAL[m.p] < VAL[best.p]) && this.ok(m)) best = m;
      if (!best) return 0;
      this.do(best); const g = VAL[best.x] + (best.pr ? VAL[best.pr] - 1 : 0) - this.swap(s); this.undo();
      return Math.max(0, g);
    }
    // 이 수로 잡을 때의 점수 결과
    trade(m) { this.do(m); const g = VAL[m.x] + (m.pr ? VAL[m.pr] - 1 : 0) - this.swap(m.to); this.undo(); return g; }
    // 둘 차례인 쪽이 잡아서 이득을 보는 칸: [{s, g, m}]
    free() {
      const by = {};
      for (const m of this.moves(true)) if (m.x) { const g = this.trade(m); if (g > 0 && (!by[m.to] || by[m.to].g < g)) by[m.to] = {s: m.to, g, m}; }
      return Object.values(by).sort((a, b) => b.g - a.g);
    }
    // 둘 차례인 쪽에 한 수 메이트가 있는가
    mate1() { return this.moves().find(m => { this.do(m); const r = this.mate(); this.undo(); return r; }); }
    // m을 둔 뒤 상대에게 내주는 점수 (양수면 손해)
    loss(m) {
      const got = VAL[m.x] + (m.pr ? VAL[m.pr] - 1 : 0);
      this.do(m); const f = this.free(); this.undo();
      return {n: (f[0] ? f[0].g : 0) - got, by: f[0]};
    }
    san(m) {
      let s;
      if (m.cs) s = m.cs === 1 ? 'O-O' : 'O-O-O';
      else if (m.p === P) s = (m.x ? name(m.f)[0] + 'x' : '') + name(m.to) + (m.pr ? '=' + CH[m.pr] : '');
      else {
        const o = this.moves().filter(x => x.p === m.p && x.to === m.to && x.f !== m.f);
        let d = '';
        if (o.length) d = !o.some(x => (x.f & 7) === (m.f & 7)) ? name(m.f)[0] : !o.some(x => x.f >> 4 === m.f >> 4) ? name(m.f)[1] : name(m.f);
        s = CH[m.p] + d + (m.x ? 'x' : '') + name(m.to);
      }
      this.do(m); if (this.check()) s += this.moves().length ? '+' : '#'; this.undo();
      return s;
    }
  }
  const uci = m => name(m.f) + name(m.to) + (m.pr ? CH[m.pr].toLowerCase() : '');

  // ── 컴퓨터 상대 ──
  const CP = [0, 100, 320, 330, 500, 900, 0];
  const T = { // 백 기준, a8부터 h1까지
    1: '0 0 0 0 0 0 0 0 50 50 50 50 50 50 50 50 10 10 20 30 30 20 10 10 5 5 10 25 25 10 5 5 0 0 0 22 22 0 0 0 5 -5 -10 0 0 -10 -5 5 5 10 10 -22 -22 10 10 5 0 0 0 0 0 0 0 0',
    2: '-50 -40 -30 -30 -30 -30 -40 -50 -40 -20 0 0 0 0 -20 -40 -30 0 10 15 15 10 0 -30 -30 5 15 20 20 15 5 -30 -30 0 15 20 20 15 0 -30 -30 5 10 15 15 10 5 -30 -40 -20 0 5 5 0 -20 -40 -50 -40 -30 -30 -30 -30 -40 -50',
    3: '-20 -10 -10 -10 -10 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 5 10 10 5 0 -10 -10 5 5 10 10 5 5 -10 -10 0 10 10 10 10 0 -10 -10 10 10 10 10 10 10 -10 -10 5 0 0 0 0 5 -10 -20 -10 -10 -10 -10 -10 -10 -20',
    4: '0 0 0 0 0 0 0 0 5 10 10 10 10 10 10 5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 0 0 0 5 5 0 0 0',
    5: '-20 -10 -10 -5 -5 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 5 5 5 5 0 -10 -5 0 5 5 5 5 0 -5 0 0 5 5 5 5 0 -5 -10 5 5 5 5 5 0 -10 -10 0 5 0 0 0 0 -10 -20 -10 -10 -5 -5 -10 -10 -20',
    6: '-30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -20 -30 -30 -40 -40 -30 -30 -20 -10 -20 -20 -20 -20 -20 -20 -10 20 20 0 0 0 0 20 20 20 30 10 0 0 10 30 20'
  };
  const PST = {}; for (const k in T) { const a = T[k].split(' ').map(Number); PST[k] = new Int16Array(128); for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) PST[k][(7 - r) * 16 + f] = a[r * 8 + f]; }
  const mid = s => Math.max(3 - (s & 7), (s & 7) - 4) + Math.max(3 - (s >> 4), (s >> 4) - 4);
  const dist = (a, b) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 4) - (b >> 4)));
  function evalPos(p) {
    const b = p.b; let s = 0, w = 0, k = 0;
    for (let a = 0; a < 128; a++) {
      if (a & 136) { a += 7; continue; }
      const v = b[a]; if (!v) continue;
      if (v > 0) { s += CP[v]; if (v < 6) { s += PST[v][a]; if (v > 1) w += CP[v]; } }
      else { s -= CP[-v]; if (v > -6) { s -= PST[-v][a ^ 112]; if (v < -1) k += CP[-v]; } }
    }
    const end = w + k < 2600, wk = p.k[1], bk = p.k[-1];
    if (!end) s += PST[6][wk] - PST[6][bk ^ 112];
    else {
      s += 6 * (mid(bk) - mid(wk));
      if (!k && w >= 500) s += 25 * mid(bk) + 12 * (7 - dist(wk, bk));
      if (!w && k >= 500) s -= 25 * mid(wk) + 12 * (7 - dist(wk, bk));
    }
    return s * p.t;
  }
  let nodes, stop, quiet;
  const STOP = {};
  const key = m => m.x ? 1000 + CP[m.x] * 10 - CP[m.p] : m.pr ? 900 : 0;
  function qs(p, a, b, d) {
    if ((++nodes & 1023) === 0 && Date.now() > stop) throw STOP;
    const e = evalPos(p); if (e >= b || d > 8) return e; if (e > a) a = e;
    const ms = p.pseudo(true).sort((x, y) => key(y) - key(x)), t = p.t;
    for (const m of ms) {
      if (m.x && e + CP[m.x] + 200 < a && !m.pr) continue;
      p.do(m); if (p.check(t)) { p.undo(); continue; }
      let s; try { s = -qs(p, -b, -a, d + 1); } finally { p.undo(); }
      if (s >= b) return s; if (s > a) a = s;
    }
    return a;
  }
  function ab(p, d, a, b, ply) {
    if ((++nodes & 1023) === 0 && Date.now() > stop) throw STOP;
    if (p.hm >= 100) return 0;
    const ch = p.check(); if (ch) d++;
    if (d <= 0) return qs(p, a, b, 0);
    const t = p.t, kq = quiet[ply] || (quiet[ply] = []);
    const ms = p.pseudo();
    for (const m of ms) m.o = key(m) || (kq[0] === m.f * 128 + m.to ? 800 : kq[1] === m.f * 128 + m.to ? 790 : PST[m.p === 6 ? 2 : m.p][t > 0 ? m.to : m.to ^ 112]);
    ms.sort((x, y) => y.o - x.o);
    let n = 0;
    for (const m of ms) {
      p.do(m); if (p.check(t)) { p.undo(); continue; }
      n++;
      let s;
      try { s = n === 1 ? -ab(p, d - 1, -b, -a, ply + 1) : -ab(p, d - 1, -a - 1, -a, ply + 1); if (n > 1 && s > a && s < b) s = -ab(p, d - 1, -b, -a, ply + 1); } finally { p.undo(); }
      if (s >= b) { if (!m.x) { const c = m.f * 128 + m.to; if (kq[0] !== c) { kq[1] = kq[0]; kq[0] = c; } } return s; }
      if (s > a) a = s;
    }
    if (!n) return ch ? -30000 + ply : 0;
    return a;
  }
  // 모든 첫 수의 점수를 매긴다. seen: 이미 나온 판(반복 방지)
  function rank(p, depth, ms, seen, wide) {
    let list = p.moves().map(m => ({m, s: key(m)})); stop = Infinity; quiet = []; nodes = 0;
    if (list.length < 2) return list;
    list.sort((x, y) => y.s - x.s);
    const end = Date.now() + ms;
    for (let d = 1; d <= depth; d++) {
      stop = d === 1 ? Infinity : end;
      const cur = []; let a = -32000;
      try {
        for (const {m} of list) {
          p.do(m); let s;
          try { s = seen && seen[p.fen().split(' ').slice(0, 4).join(' ')] ? 0 : -ab(p, d - 1, -32000, wide ? 32000 : -a + 1, 1); } finally { p.undo(); }
          cur.push({m, s}); if (s > a) a = s;
        }
      } catch (e) { if (e !== STOP) throw e; if (cur.length && cur[0].s >= a) { /* 이전 깊이의 순서를 쓴다 */ } break; }
      list = cur.sort((x, y) => y.s - x.s);
      if (list[0].s > 29000) break;
    }
    return list;
  }
  // 상대 힘 1~6. 낮은 단계도 공짜 말은 자주 잡는다. 그래야 실수를 배운다.
  const LV = [null, {d: 1, n: 260, free: .75, r: .45}, {d: 1, n: 140, free: .9, r: .15}, {d: 2, n: 80, free: 1, r: 0}, {d: 3, n: 40, free: 1, r: 0}, {d: 4, n: 14, free: 1, r: 0}, {d: 7, n: 0, free: 1, r: 0}];
  function think(fen, level, seen) {
    const p = new Pos(fen), L = LV[level], all = p.moves();
    if (!all.length) return null;
    if (level < 3) {
      const f = p.free().filter(x => x.g >= 2);
      if (f.length && Math.random() < L.free) return uci(f[0].m);
      if (Math.random() < L.r) return uci(all[Math.random() * all.length | 0]);
    }
    const l = rank(p, L.d, level === 6 ? 1500 : 900, level > 2 ? seen : null, L.n > 0);
    if (L.n && l[0].s < 29000) for (const x of l) x.s += (Math.random() - .5) * 2 * L.n;
    return uci(l.sort((x, y) => y.s - x.s)[0].m);
  }
  return {Pos, START, VAL, name, sq, uci, think, rank, P, N, B, R, Q, K};
})();
if (typeof importScripts === 'function') onmessage = e => { const {id, fen, level, seen} = e.data; postMessage({id, m: Chess.think(fen, level, seen)}); };
if (typeof module !== 'undefined') module.exports = Chess;
