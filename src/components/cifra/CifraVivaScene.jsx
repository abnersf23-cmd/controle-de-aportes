// O Cifra vivo em 3D. Ele:
// - fica sentado em cima dos cards (perto dos números) e acompanha a rolagem da tela;
// - pode ser arrastado com o mouse; solta num lugar sem card, tira a nota de R$ 100 e flutua nela;
// - olha para o mouse, reage a cliques, cochila e usa as roupas das datas comemorativas;
// - leva o balão junto: a dica da tela e as respostas aparecem nele (CifraStrip variant="balao");
// - quando você pede para abrir uma tela, anda até o menu e aperta;
// - quando você pede para mostrar algo, monta um quadro com gráfico na hora e senta nele.
// Tudo sem IA: o desenho é lib/cifra3d.js e as regras são lib/cifraViva.js.
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { createCifra3D, FEET } from '@/lib/cifra3d';
import { balloonSpot, homeSpot, surfaceBelow } from '@/lib/cifraViva';
import { resolveFace } from '@/lib/cifraLook';
import { brl } from '@/lib/finance';
import CifraStrip from './CifraStrip';
import { useCifra } from './CifraContext';
import { estaFalando, nivelVoz } from '@/lib/vozNivel';

const MOOD3D = {
  feliz: 'normal',
  comemorando: 'comemorando',
  pensando: 'pensando',
  alerta: 'alerta',
  dormindo: 'dormindo',
  ai: 'ai',
  suor: 'alerta',
  olhando: 'normal'
};
const FALAS = ['Oi! Tô de olho nos seus números.', 'Cócegas não!', 'Pode me arrastar para onde quiser.', 'Me pede algo lá embaixo que eu mostro.'];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const visible = el => {
  if (!el?.isConnected) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
};

export default function CifraVivaScene({ navFor }) {
  const c = useCifra();
  const cRef = useRef(c);
  cRef.current = c;
  const refs = {
    pig: useRef(null),
    canvas: useRef(null),
    hit: useRef(null),
    shadow: useRef(null),
    balao: useRef(null),
    fala: useRef(null),
    quadro: useRef(null)
  };
  const api = useRef(null);
  const [quadro, setQuadro] = useState(null);
  const quadroRef = useRef(null);
  quadroRef.current = quadro;

  // Motor: um laço de desenho, sem render do React a cada quadro.
  useEffect(() => {
    const pigEl = refs.pig.current;
    let three;
    try {
      three = createCifra3D(refs.canvas.current);
    } catch {
      return undefined; // sem 3D: a faixa volta na próxima abertura (hasWebGL decide)
    }
    const reducedQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduced = () => reducedQ.matches || document.documentElement.classList.contains('no-motion');
    let W = 150,
      H = 188;
    const size = () => {
      const small = window.innerWidth < 640;
      W = small ? 118 : 150;
      H = small ? 148 : 188;
      pigEl.style.width = `${W}px`;
      pigEl.style.height = `${H}px`;
      const r = W * 0.31;
      Object.assign(refs.hit.current.style, { left: `${W / 2 - r}px`, top: `${H * 0.672 - r}px`, width: `${2 * r}px`, height: `${2 * r}px` });
      three.resize(W, H);
    };
    size();

    const S = {
      x: window.innerWidth - 220,
      y: 140,
      mode: 'sit', // sit | hop | drag | fall | fly
      anchor: null, // { el, dx }
      path: [],
      hop: null,
      cb: null,
      vy: 0,
      face: 0,
      busy: false,
      off: 0, // segundos com o card fora da tela
      react: null, // { mood, until }
      down: null,
      pressing: 0,
      lastEvent: null,
      mouse: null,
      shake: 0
    };
    const feet = () => ({ x: S.x + W / 2, y: S.y + H * FEET });
    const placeAt = (fx, fy) => {
      S.x = fx - W / 2;
      S.y = fy - H * FEET;
    };
    const say = (text, ms = 2600) => {
      const f = refs.fala.current;
      if (!f) return;
      f.textContent = text;
      clearTimeout(say.t);
      say.t = setTimeout(() => (f.textContent = ''), ms);
    };
    const react = (mood, ms = 1800) => (S.react = { mood, until: performance.now() + ms });
    const surfaces = () =>
      [...document.querySelectorAll('main .card, [data-cifra-pouso]')]
        .map(el => ({ el, r: visible(el) }))
        .filter(s => s.r && s.r.height > 30 && s.r.bottom > 0 && s.r.top < window.innerHeight);

    const land = (k = 1) => three.squash(-5.5 * k);
    const nextHop = () => {
      const f = feet(),
        p = S.path.shift();
      if (!p) {
        S.mode = 'sit';
        S.face = 0;
        const cb = S.cb;
        S.cb = null;
        cb?.();
        return;
      }
      const d = Math.hypot(p.x - f.x, p.y - f.y);
      S.face = clamp((p.x - f.x) / 120, -0.9, 0.9);
      S.hop = { x0: f.x, y0: f.y, x1: p.x, y1: p.y, t: 0, d: 0.3 + d / 1200, h: 30 + Math.max(0, f.y - p.y) * 0.35 + d * 0.12 };
      S.mode = 'hop';
      three.set({ carpet: false });
      three.squash(3);
    };
    const hopTo = (p, cb) => {
      const f = feet();
      const d = Math.hypot(p.x - f.x, p.y - f.y);
      S.path = [];
      if (reduced() || d < 4) {
        placeAt(p.x, p.y);
        S.mode = 'sit';
        three.set({ carpet: false });
        land(0.6);
        cb?.();
        return;
      }
      const n = Math.max(1, Math.ceil(d / 220));
      for (let i = 1; i <= n; i++) S.path.push({ x: lerp(f.x, p.x, i / n), y: lerp(f.y, p.y, i / n) });
      S.cb = cb;
      nextHop();
    };
    // Sem lugar para sentar: flutua na nota de R$ 100.
    // user = foi você que soltou ali: fica voando até você pôr numa base.
    const flyHere = (msg, user = false) => {
      S.mode = 'fly';
      S.userFly = user;
      S.anchor = null;
      three.set({ carpet: true });
      if (msg) say(msg, 3200);
    };
    const sitOn = (el, fx) => {
      const r = visible(el);
      if (!r) return;
      S.anchor = { el, dx: clamp(fx - r.left, 20, r.width - 20) };
    };
    // Nunca em cima de um botão: procura um ponto livre ao longo do card.
    const INTER = 'button,a[href],input,select,textarea,label,summary,[role="button"],[role="tab"],[role="switch"]';
    const covers = (fx, fy) => {
      const rr = W * 0.36;
      const cy = fy - H * (FEET - 0.672);
      for (const kx of [-0.9, -0.45, 0, 0.45, 0.9])
        for (const ky of [-0.9, -0.3, 0.3, 0.9]) {
          const els = document.elementsFromPoint(fx + kx * rr, cy + ky * rr);
          const el = els.find(e => !e.closest('.cv-pig,.cv-balao,.cv-shadow'));
          if (el && el.closest(INTER)) return true;
        }
      return false;
    };
    const freeDx = (r, want) => {
      const lo = Math.min(W / 2, r.width / 2);
      const hi = Math.max(lo, r.width - W / 2);
      const steps = [0];
      for (let d = 30; d <= r.width; d += 30) steps.push(-d, d);
      for (const s of steps) {
        const dx = clamp(want + s, lo, hi);
        if (!covers(r.left + dx, r.top + 4)) return dx;
      }
      return null;
    };
    // Mora no card visível mais alto (canto direito, perto dos números).
    const rehome = () => {
      if (S.busy || S.mode === 'drag' || S.mode === 'hop') return;
      const list = surfaces();
      // O card mais alto; se ali só tem botão embaixo, tenta o próximo.
      let spot = null;
      let dx = null;
      const skip = new Set();
      for (let k = 0; k < 8; k++) {
        spot = homeSpot(
          list.map((s, i) => (skip.has(i) ? { top: -1e4, left: 0, right: 0 } : s.r)),
          { minTop: 110, maxTop: window.innerHeight - 220, width: W }
        );
        if (!spot) break;
        dx = freeDx(list[spot.i].r, spot.dx);
        if (dx != null) break;
        skip.add(spot.i);
        spot = null;
      }
      if (!spot) {
        if (S.mode !== 'fly') {
          const f = feet();
          hopTo({ x: clamp(f.x, W, window.innerWidth - W), y: clamp(f.y, 160, window.innerHeight - 170) }, () => flyHere());
        }
        return;
      }
      const { el, r } = list[spot.i];
      S.anchor = null;
      S.userFly = false;
      hopTo({ x: r.left + dx, y: r.top + 4 }, () => sitOn(el, r.left + dx));
    };

    // Andar até o menu e apertar (pedido "abre gastos" ou "Abrir a aba" do quadro).
    const pressNav = (tab, go) => {
      const sec = navFor?.(tab);
      const btn = [...document.querySelectorAll(`[data-cifra-nav="${sec}"]`)].find(b => visible(b));
      const r = btn && visible(btn);
      if (!r || reduced()) {
        go();
        return;
      }
      S.busy = true;
      S.anchor = null;
      react('pensando', 2000);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        btn.classList.add('cv-press');
        S.pressing = 0.3;
        land(1.4);
        setTimeout(() => {
          btn.classList.remove('cv-press');
          go();
          S.busy = false;
          react('feliz', 1500);
          setTimeout(rehome, 450);
        }, 280);
      };
      hopTo({ x: clamp(r.left + Math.min(r.width / 2, 90), W / 2, window.innerWidth - W / 2), y: r.top + 4 }, finish);
      setTimeout(finish, 1200 + Math.hypot(r.left - S.x, r.top - S.y) * 2.6);
    };
    // Quadro novo: ele pula para cima dele.
    const sitOnQuadro = () => {
      const el = refs.quadro.current;
      const r = visible(el);
      if (!r) return;
      S.busy = false;
      S.anchor = null;
      const x = r.right - 70;
      hopTo({ x, y: r.top + 4 }, () => {
        sitOn(el, x);
        react('feliz', 1600);
      });
    };
    api.current = {
      pressNav,
      sitOnQuadro,
      rehome,
      react,
      say,
      flyHere,
      get S() {
        return S;
      }
    };
    if (cRef.current?.vivaRef) cRef.current.vivaRef.current = { pressNav };

    // Arrastar e clicar.
    const hit = refs.hit.current;
    const onDown = e => {
      e.preventDefault();
      hit.setPointerCapture?.(e.pointerId);
      S.down = { px: e.clientX, py: e.clientY, ox: e.clientX - S.x, oy: e.clientY - S.y, moved: false, lx: e.clientX, vx: 0 };
    };
    const onMove = e => {
      const d = S.down;
      if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.px, e.clientY - d.py) > 6) {
        d.moved = true;
        S.mode = 'drag';
        S.path = [];
        S.cb = null;
        S.busy = false;
        S.anchor = null;
        three.set({ carpet: false });
        react('alerta', 700);
        say('Ei! Pra onde a gente vai?', 2000);
      }
      if (d.moved) {
        S.x = clamp(e.clientX - d.ox, -W * 0.2, window.innerWidth - W * 0.8);
        S.y = clamp(e.clientY - d.oy, -H * 0.3, window.innerHeight - H * 0.8);
        d.vx = lerp(d.vx, e.clientX - d.lx, 0.4);
        d.lx = e.clientX;
      }
    };
    const onUp = () => {
      const d = S.down;
      S.down = null;
      if (!d) return;
      if (!d.moved) {
        three.spinCoin();
        react('feliz');
        if (S.mode === 'sit' || S.mode === 'fly') three.squash(3);
        say(FALAS[(onUp.i = ((onUp.i || 0) + 1) % FALAS.length)]);
        return;
      }
      const f = feet();
      const list = surfaces();
      const i = surfaceBelow(
        list.map(s => s.r),
        f.x,
        f.y
      );
      if (i < 0 || list[i].r.top - f.y > 28) {
        // Longe da barra de baixo, para não ficar escondido atrás dela.
        const maxY = window.innerHeight - 110;
        if (f.y > maxY) hopTo({ x: f.x, y: maxY }, () => flyHere('Sem chão? Sem problema: tapete voador de R$ 100!', true));
        else flyHere('Sem chão? Sem problema: tapete voador de R$ 100!', true);
      } else {
        S.mode = 'fall';
        S.vy = 0;
        S.fallTo = list[i].el;
      }
    };
    const onKey = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        react('feliz');
        three.spinCoin();
        say(FALAS[0]);
      }
    };
    hit.addEventListener('pointerdown', onDown);
    hit.addEventListener('pointermove', onMove);
    hit.addEventListener('pointerup', onUp);
    hit.addEventListener('pointercancel', onUp);
    hit.addEventListener('keydown', onKey);
    const onWinMove = e => (S.mouse = { x: e.clientX, y: e.clientY });
    const onWinDown = e => {
      if (hit.contains(e.target) || refs.balao.current?.contains(e.target)) return;
      S.mouse = { x: e.clientX, y: e.clientY };
      if (!S.busy && (S.mode === 'sit' || S.mode === 'fly')) three.squash(2.2);
    };
    window.addEventListener('pointermove', onWinMove, { passive: true });
    window.addEventListener('pointerdown', onWinDown, { passive: true });
    const onResize = () => {
      size();
      if (S.mode === 'fly') {
        S.x = clamp(S.x, 0, window.innerWidth - W);
        S.y = clamp(S.y, 0, window.innerHeight - 110 - H * FEET);
      }
    };
    window.addEventListener('resize', onResize);

    // Laço.
    let raf = 0,
      last = performance.now(),
      zzT = 0;
    const tick = now => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const cx = cRef.current;
      const look = cx?.look || {};
      // Humor: reação rápida (clique, arrasto) > o que o app diz (resolveFace).
      const face = resolveFace(cx?.busy ? 'pensando' : cx?.mood || 'calma', look);
      const ev = look.event;
      if (ev && ev.id !== S.lastEvent) {
        S.lastEvent = ev.id;
        if (ev.type === 'aporte') three.coinIn();
        if (ev.type === 'gasto') {
          three.coinOut();
          S.shake = 0.5;
        }
        if (ev.type === 'meta') three.spin();
      }
      // Você apertou Confirmar no balão: ele "aperta" junto.
      const st = cx?.last ? `${cx.last.id}:${cx.last.state}` : '';
      if (st !== S.lastState) {
        if (cx?.last?.state === 'running') {
          S.pressing = 0.35;
          land(1.2);
        }
        if (cx?.last?.state === 'done') react('feliz', 1800);
        S.lastState = st;
      }
      const quick = S.react && S.react.until > now ? S.react.mood : null;
      const sleeping = !quick && face.mood === 'dormindo';
      three.set({
        mood: quick || MOOD3D[face.mood] || 'normal',
        outfit: look.outfit || null,
        fat: look.fat || 1,
        sweat: face.mood === 'suor'
      });
      // Movimento.
      if (S.mode === 'hop') {
        const h = S.hop;
        h.t += dt / h.d;
        const k = Math.min(1, h.t);
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        placeAt(lerp(h.x0, h.x1, e), lerp(h.y0, h.y1, e) - h.h * 4 * k * (1 - k));
        if (k >= 1) {
          land(0.8);
          nextHop();
        }
      } else if (S.mode === 'fall') {
        const r = visible(S.fallTo);
        S.vy += 2600 * dt;
        S.y += S.vy * dt;
        const target = r ? r.top + 4 : window.innerHeight - 90;
        if (feet().y >= target) {
          const fx = feet().x;
          placeAt(fx, target);
          S.mode = 'sit';
          land(Math.min(1.8, S.vy / 700));
          if (r) sitOn(S.fallTo, fx);
          else flyHere();
          react('feliz', 1400);
        }
      } else if (S.mode === 'sit') {
        const a = S.anchor;
        const r = a && visible(a.el);
        if (r) {
          placeAt(r.left + Math.min(a.dx, r.width - 20), r.top + 4);
          const out = r.top < 70 || r.top > window.innerHeight - 70;
          S.off = out ? S.off + dt : 0;
          if (S.off > 0.5) {
            S.off = 0;
            rehome();
          }
          // A tela mudou e apareceu um botão embaixo dele? Ele chega para o lado.
          S.chk = (S.chk || 0) + dt;
          if (S.chk > 0.4 && !S.busy) {
            S.chk = 0;
            const f = feet();
            if (covers(f.x, f.y)) {
              const dx = freeDx(r, a.dx);
              if (dx != null && Math.abs(dx - a.dx) > 2) {
                S.anchor = null;
                hopTo({ x: r.left + dx, y: r.top + 4 }, () => sitOn(a.el, r.left + dx));
              } else if (dx == null) {
                S.anchor = null;
                flyHere();
              }
            }
          }
        } else if (!S.busy) rehome();
      } else if (S.mode === 'fly' && !S.busy) {
        S.chk = (S.chk || 0) + dt;
        if (S.chk > 0.6) {
          S.chk = 0;
          const f = feet();
          // Voando por conta própria (a tela ainda carregava): procura um card de novo.
          if (!S.userFly) rehome();
          if (S.mode === 'fly' && covers(f.x, f.y)) {
            // Em cima de um botão: sai flutuando para o lado.
            for (let d = 40; d < window.innerWidth; d += 40) {
              const nx = [f.x - d, f.x + d].find(x => x > W / 2 && x < window.innerWidth - W / 2 && !covers(x, f.y));
              if (nx != null) {
                const user = S.userFly;
                hopTo({ x: nx, y: f.y }, () => flyHere(null, user));
                break;
              }
            }
          }
        }
      }
      // Olhar: mouse, ou o card de que ele está falando (brilho roxo).
      let lk = [0, 0];
      const f = feet();
      const cy = S.y + H * 0.6;
      let target = S.mouse;
      if (look.looking) {
        const g = visible(document.querySelector('.ring-violet-500\\/60'));
        if (g) target = { x: g.left + g.width / 2, y: g.top + g.height / 2 };
      }
      if (target) lk = [clamp((target.x - f.x) / 320, -0.6, 0.6), clamp((target.y - cy) / 420, -0.35, 0.4)];
      S.pressing = Math.max(0, S.pressing - dt);
      const out = three.frame(dt, t, {
        look: lk,
        face: S.face,
        drag: S.mode === 'drag' && S.down ? S.down.vx : 0,
        dangling: S.mode === 'drag' || S.mode === 'fall',
        walking: S.mode === 'hop' && S.hop.x0 !== S.hop.x1,
        hopK: S.hop?.t,
        pressing: S.pressing > 0,
        waving: quick === 'feliz' && S.mode !== 'drag',
        sleeping,
        reduced: reduced(),
        talking: estaFalando(),
        talk: nivelVoz()
      });
      if (S.down) S.down.vx *= 0.9;
      // Posição na tela (o tapete desce a câmera; aqui compensa para ele não pular).
      const bob = S.mode === 'fly' && !reduced() ? Math.sin(t * 2.2) * 5 : 0;
      let sx = 0;
      if (S.shake > 0) {
        S.shake -= dt;
        if (!reduced()) sx = Math.sin(t * 70) * 3;
      }
      const csPx = (out.camShift * H) / 4.3;
      pigEl.style.transform = `translate(${S.x + sx}px, ${S.y + bob + csPx}px)`;
      // Sombra no card de baixo (some quando ele está no tapete).
      const sh = refs.shadow.current;
      if (sh) {
        const flying = S.mode === 'fly' || S.mode === 'drag';
        sh.style.opacity = flying ? '0' : '1';
        sh.style.transform = `translate(${f.x - 55}px, ${f.y - 9}px) scale(${W / 150}, 1)`;
      }
      // Balão junto dele.
      const b = refs.balao.current;
      if (b) {
        // Com o quadro aberto, o próprio quadro é a resposta: o balão descansa.
        const q = quadroRef.current;
        const restStrip = Boolean(q && cx?.last?.id === q.id);
        b.classList.toggle('cv-rest', restStrip);
        const hasStrip = b.querySelector('section') && !restStrip;
        const hasFala = refs.fala.current?.textContent;
        const mini = hasStrip && !hasFala && b.querySelector('.cv-dot');
        b.classList.toggle('cv-off', !hasStrip && !hasFala);
        b.classList.toggle('cv-mini', Boolean(mini));
        const bw = b.offsetWidth,
          bh = b.offsetHeight;
        if (mini) b.style.transform = `translate(${S.x + W * 0.72}px, ${S.y + H * 0.36 + csPx}px)`;
        else {
          const spot = balloonSpot({ x: S.x, y: S.y + csPx, w: W, h: H }, { bw, bh }, { vw: window.innerWidth, vh: window.innerHeight, top: 8, bottom: 90 });
          b.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px)`;
        }
      }
      // Zzz do cochilo.
      if (sleeping && now > zzT) {
        zzT = now + 900;
        const z = document.createElement('i');
        z.className = 'cv-zz';
        z.textContent = 'z';
        z.style.left = `${S.x + W * 0.7}px`;
        z.style.top = `${S.y + H * 0.3}px`;
        z.style.fontSize = `${14 + Math.random() * 8}px`;
        document.body.appendChild(z);
        setTimeout(() => z.remove(), 2400);
      }
    };
    raf = requestAnimationFrame(tick);
    setTimeout(rehome, 300);
    return () => {
      cancelAnimationFrame(raf);
      hit.removeEventListener('pointerdown', onDown);
      hit.removeEventListener('pointermove', onMove);
      hit.removeEventListener('pointerup', onUp);
      hit.removeEventListener('pointercancel', onUp);
      hit.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerdown', onWinDown);
      window.removeEventListener('resize', onResize);
      if (cRef.current?.vivaRef) cRef.current.vivaRef.current = null;
      three.dispose();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Trocou de tela: fecha o quadro e ele procura um card novo.
  const tab = c?.tab;
  useEffect(() => {
    setQuadro(null);
    const tm = setTimeout(() => api.current?.rehome(), 350);
    return () => clearTimeout(tm);
  }, [tab]);

  // Resposta com quadro: monta o quadro perto dele.
  const last = c?.last;
  useEffect(() => {
    if (last?.quadro && last.id !== quadroRef.current?.id) setQuadro({ id: last.id, ...last.quadro });
  }, [last]);
  useEffect(() => {
    if (!quadro) return undefined;
    const el = refs.quadro.current;
    const S = api.current?.S;
    if (el && S) {
      const w = el.offsetWidth,
        h = el.offsetHeight;
      const fx = S.x + 75,
        fy = S.y + 170;
      const left = clamp(fx - w / 2, 12, window.innerWidth - w - 12);
      const top = clamp(fy - 30, 110, Math.max(110, window.innerHeight - h - 110));
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      el.style.setProperty('--ox', `${fx - left}px`);
    }
    const tm = setTimeout(() => api.current?.sitOnQuadro(), 380);
    return () => clearTimeout(tm);
  }, [quadro?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const closeQuadro = () => {
    setQuadro(null);
    setTimeout(() => api.current?.rehome(), 60);
  };
  const openAba = () => {
    const aba = quadro?.aba;
    setQuadro(null);
    if (aba) api.current?.pressNav(aba, () => c.goTo(aba));
  };

  return (
    <>
      <div ref={refs.shadow} className="cv-shadow" aria-hidden="true" />
      <div ref={refs.pig} className="cv-pig">
        <canvas ref={refs.canvas} aria-hidden="true" />
        <div ref={refs.hit} className="cv-hit" role="button" tabIndex={0} aria-label="Cifra. Clique para interagir ou arraste para outro lugar." />
      </div>
      {quadro && (
        <section
          ref={refs.quadro}
          data-cifra-pouso=""
          className="cv-quadro card no-lift rounded-[20px] p-4 shadow-xl"
          aria-label={`Quadro do Cifra: ${quadro.titulo}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-semibold">{quadro.titulo}</p>
              <p className="text-sm text-muted">
                <span className="num mr-1.5 text-lg font-bold text-ink">{quadro.destaque}</span>
                {quadro.resumo}
              </p>
            </div>
            <button className="btn-ghost p-2" onClick={closeQuadro} aria-label="Fechar quadro">
              <X size={16} />
            </button>
          </div>
          <Grafico q={quadro} />
          <div className="mt-3 flex justify-end gap-2">
            <button className="btn-secondary min-h-[40px] px-4 text-[13px]" onClick={openAba}>
              Abrir a aba
            </button>
            <button className="btn-primary min-h-[40px] px-4 text-[13px]" onClick={closeQuadro}>
              Fechar
            </button>
          </div>
        </section>
      )}
      <div ref={refs.balao} className="cv-balao cv-off" aria-live="polite">
        <p ref={refs.fala} className="cv-fala" />
        <CifraStrip variant="balao" />
      </div>
    </>
  );
}

// Gráfico do quadro: barras (categorias, carteira), linha (patrimônio) ou colunas (proventos).
function Grafico({ q }) {
  const max = Math.max(...q.itens.map(i => i.value), 1);
  if (q.tipo === 'barras')
    return (
      <ul className="mt-3 space-y-1.5">
        {q.itens.map(i => (
          <li key={i.label} className="grid grid-cols-[7.5rem_minmax(0,1fr)_5.5rem] items-center gap-2 text-[13px]">
            <span className="truncate">{i.label}</span>
            <span className="h-3 rounded-full" style={{ width: `${Math.max(3, (i.value / max) * 100)}%`, background: i.color || 'rgb(var(--accent))' }} />
            <span className="num text-right">{brl(i.value)}</span>
          </li>
        ))}
      </ul>
    );
  if (q.tipo === 'colunas')
    return (
      <div className="mt-3 flex h-36 items-end gap-2">
        {q.itens.map(i => (
          <div key={i.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-[11px] text-muted">
            <span className="num font-semibold text-ink">{brl(i.value).replace(/\s/g, ' ')}</span>
            <span className="w-full rounded-t-md bg-amber-400" style={{ height: `${Math.max(4, (i.value / max) * 90)}px`, opacity: i.previsto ? 0.45 : 1 }} />
            {i.label}
          </div>
        ))}
      </div>
    );
  // Linha.
  const w = 400,
    h = 150,
    pd = 22;
  const vals = q.itens.map(i => i.value);
  const lo = Math.min(...vals) * 0.98,
    hi = Math.max(...vals) * 1.01 || 1;
  const X = i => pd + (i * (w - 2 * pd)) / Math.max(1, q.itens.length - 1);
  const Y = v => h - 22 - ((v - lo) / (hi - lo || 1)) * (h - 40);
  const d = q.itens.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.value).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 block w-full" role="img" aria-label={`Gráfico de linha: ${q.titulo}`}>
      <path d={`${d} L${X(q.itens.length - 1)} ${h - 22} L${X(0)} ${h - 22}Z`} fill="rgb(var(--accent) / 0.14)" />
      <path d={d} fill="none" stroke="rgb(var(--accent))" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {q.itens.map((p, i) => (
        <g key={p.label + i}>
          <circle cx={X(i)} cy={Y(p.value)} r="3.5" fill="rgb(var(--accent))" />
          <text x={X(i)} y={h - 4} fontSize="11" textAnchor="middle" fill="rgb(var(--faint))">
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
