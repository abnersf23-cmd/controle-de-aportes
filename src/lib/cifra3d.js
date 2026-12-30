// O Cifra em 3D: o porquinho cofrinho montado com formas do three.js (sem arquivo de modelo,
// sem internet). Este arquivo só desenha: quem decide onde ele está, o humor e a roupa é o
// CifraViva.jsx. Tudo roda no próprio computador.
//
// createCifra3D(canvas) devolve { resize, set, react, coinIn, coinOut, frame, dispose }.
import * as THREE from 'three';
import notaUrl from '@/assets/nota-100.jpg';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Expressões: olhos (bolinha, arco feliz, meio fechado, fechado), boca e sobrancelhas.
export const EXPR = {
  normal: { eye: 'ball', es: 1, mouth: 'smile', brow: 0 },
  feliz: { eye: 'arc', mouth: 'open', brow: 0 },
  pensando: { eye: 'ball', es: 0.9, mouth: 'flat', brow: 1, tilt: 0.12, arm: 'chin', look: true },
  alerta: { eye: 'ball', es: 1.3, mouth: 'o', brow: 2 },
  ai: { eye: 'arc', flip: true, mouth: 'o', brow: 2 },
  comemorando: { eye: 'arc', mouth: 'open', arm: 'up' },
  calma: { eye: 'half', mouth: 'smile' },
  dormindo: { eye: 'closed', mouth: 'smile' }
};

// Altura visível da câmera em unidades (o canvas tem proporção 0,8). Os pés ficam a 92% da altura.
export const VIEW_H = 4.3;
export const FEET = 0.92;

function envMap(renderer) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), new THREE.MeshBasicMaterial({ color: 0x1a2433, side: THREE.BackSide })));
  const panel = (w, h, x, y, z, c, s) => {
    const m = new THREE.MeshBasicMaterial({ color: c });
    m.color.multiplyScalar(s);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.set(x, y, z);
    p.lookAt(0, 0, 0);
    env.add(p);
  };
  panel(6, 2.5, 0, 5.5, 1, 0xffffff, 3);
  panel(2.5, 4, -5.5, 1, 2, 0xffffff, 1.6);
  panel(3, 4, 5.5, 0, 1, 0xb8ffe6, 1);
  panel(6, 2, 0, -5.5, 0, 0x34d399, 0.6);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.04).texture;
  pm.dispose();
  return tex;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createCifra3D(canvas) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 0.92;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, 0.8, 0.1, 50);
  cam.position.set(0, 0.74, 7.5);
  cam.lookAt(0, 0.74, 0);
  scene.environment = envMap(R);
  scene.add(new THREE.HemisphereLight(0xdffff0, 0x0b1a14, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(-2.5, 4, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ff5d0, 1.1);
  rim.position.set(3, 1.5, -3);
  scene.add(rim);

  const own = []; // geometrias, materiais e texturas para liberar no dispose
  const keep = x => (own.push(x), x);
  const phys = (hex, o = {}) => keep(new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, ...o }));
  const std = (hex, o = {}) => keep(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.4, ...o }));
  const M = {
    body: phys('#0e9f6e', { clearcoatRoughness: 0.08 }),
    snout: phys('#34c58e', { roughness: 0.28 }),
    dark: std('#06281d', { roughness: 0.25 }),
    eye: phys('#0a1410', { roughness: 0.08 }),
    white: keep(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    cheek: keep(new THREE.MeshStandardMaterial({ color: '#fb7185', transparent: true, opacity: 0.55, roughness: 0.6 })),
    ear: phys('#0c8f63'),
    earIn: std('#f9a8d4', { roughness: 0.6 }),
    hoof: phys('#0b7a55'),
    gold: phys('#f5c518', { metalness: 1, roughness: 0.22, clearcoat: 0.6 }),
    sweat: phys('#7dd3fc', { transparent: true, opacity: 0.85 })
  };
  const root = new THREE.Group();
  scene.add(root);
  const pig = new THREE.Group();
  root.add(pig);
  const G = (geo, mat, x = 0, y = 0, z = 0, parent = pig) => {
    keep(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const group = (parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  // Corpo, focinho, fenda, orelhas, bochechas.
  G(new THREE.SphereGeometry(1, 64, 48), M.body);
  G(new THREE.CylinderGeometry(0.33, 0.36, 0.24, 40), M.snout, 0, -0.06, 0.95).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) G(new THREE.SphereGeometry(0.06, 16, 12), M.dark, s * 0.11, -0.06, 1.075).scale.set(1, 1.4, 0.4);
  G(new THREE.BoxGeometry(0.56, 0.07, 0.15), M.dark, 0, 0.985, -0.05);
  for (const s of [-1, 1]) {
    const e = group(pig, s * 0.5, 0.78, 0.12);
    e.rotation.set(-0.15, 0, -s * 0.5);
    G(new THREE.ConeGeometry(0.24, 0.42, 24), M.ear, 0, 0.16, 0, e);
    G(new THREE.ConeGeometry(0.15, 0.28, 20), M.earIn, 0, 0.13, 0.08, e).scale.z = 0.4;
    const c = G(new THREE.SphereGeometry(0.14, 20, 14), M.cheek, s * 0.6, -0.16, 0.74);
    c.scale.set(1, 0.75, 0.35);
    c.lookAt(s * 1.2, -0.32, 1.48);
  }
  const sweat = G(new THREE.SphereGeometry(0.08, 16, 12), M.sweat, 0.55, 0.55, 0.78);
  sweat.scale.set(1, 1.4, 0.7);
  sweat.visible = false;

  // Olhos.
  const eyes = [-1, 1].map(s => {
    const g = group(pig, s * 0.33, 0.28, 0.86);
    const ball = G(new THREE.SphereGeometry(0.125, 24, 18), M.eye, 0, 0, 0, g);
    const hl = G(new THREE.SphereGeometry(0.035, 10, 8), M.white, -0.035, 0.045, 0.075, g);
    const arc = G(new THREE.TorusGeometry(0.1, 0.028, 8, 20, Math.PI), M.eye, 0, -0.03, 0.04, g);
    const line = G(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 8), M.eye, 0, 0, 0.05, g);
    line.rotation.z = Math.PI / 2;
    const brow = G(new THREE.CylinderGeometry(0.022, 0.022, 0.17, 8), M.dark, 0, 0.2, 0, g);
    return { g, ball, hl, arc, line, brow, s, bx: s * 0.33 };
  });
  // Boca.
  const mouth = {
    smile: G(new THREE.TorusGeometry(0.1, 0.024, 8, 20, Math.PI), M.dark, 0, -0.37, 0.93),
    open: G(new THREE.CircleGeometry(0.13, 24, Math.PI, Math.PI), M.dark, 0, -0.34, 0.945),
    o: G(new THREE.TorusGeometry(0.06, 0.022, 8, 20), M.dark, 0, -0.42, 0.91),
    flat: G(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), M.dark, 0, -0.4, 0.92)
  };
  for (const m of Object.values(mouth)) m.lookAt(m.position.clone().multiplyScalar(2));
  mouth.smile.rotateZ(Math.PI);
  mouth.flat.rotateZ(Math.PI / 2);

  // Patas, rabinho e bracinhos.
  const legs = [
    [-0.45, 0.38],
    [0.45, 0.38],
    [-0.45, -0.38],
    [0.45, -0.38]
  ].map(([x, z]) => {
    const g = group(pig, x, -0.78, z);
    G(new THREE.CylinderGeometry(0.17, 0.15, 0.32, 24), M.body, 0, -0.14, 0, g);
    G(new THREE.CylinderGeometry(0.155, 0.16, 0.07, 24), M.hoof, 0, -0.31, 0, g);
    return g;
  });
  const tail = G(new THREE.TorusGeometry(0.09, 0.035, 10, 24, Math.PI * 1.6), M.ear, 0, -0.05, -1.02);
  tail.rotation.y = Math.PI / 2;
  const arms = [-1, 1].map(s => {
    const g = group(pig, s * 0.88, -0.12, 0.28);
    G(new THREE.CylinderGeometry(0.11, 0.12, 0.34, 20), M.body, 0, -0.17, 0, g);
    G(new THREE.SphereGeometry(0.13, 20, 14), M.snout, 0, -0.36, 0, g);
    return g;
  });

  // Moeda (na mão e a que voa para a fenda).
  const coinFace = canvasTex(256, 256, x => {
    const g = x.createRadialGradient(100, 90, 20, 128, 128, 128);
    g.addColorStop(0, '#fff3b0');
    g.addColorStop(0.6, '#f5c518');
    g.addColorStop(1, '#b7860b');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = '#a87a08';
    x.lineWidth = 14;
    x.beginPath();
    x.arc(128, 128, 104, 0, 7);
    x.stroke();
    x.fillStyle = '#9a6f06';
    x.font = 'bold 150px Inter, Arial, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('$', 128, 138);
  });
  keep(coinFace);
  const faceMat = keep(new THREE.MeshPhysicalMaterial({ map: coinFace, metalness: 0.85, roughness: 0.28, clearcoat: 0.5 }));
  const coinGeo = keep(new THREE.CylinderGeometry(0.27, 0.27, 0.07, 40));
  const mkCoin = () => {
    const m = new THREE.Mesh(coinGeo, [M.gold, faceMat, faceMat]);
    m.rotation.x = Math.PI / 2;
    return m;
  };
  const coinHold = group(arms[1], 0.05, -0.48, 0.2);
  const coin = mkCoin();
  coinHold.add(coin);
  const fly = mkCoin();
  fly.visible = false;
  pig.add(fly);

  // Tapete voador: a nota de R$ 100.
  const notaTex = new THREE.TextureLoader().load(notaUrl);
  notaTex.colorSpace = THREE.SRGBColorSpace;
  notaTex.anisotropy = 4;
  keep(notaTex);
  const tapGeo = keep(new THREE.PlaneGeometry(2.85, 1.27, 30, 8));
  const tapBase = tapGeo.attributes.position.array.slice();
  const tapete = new THREE.Mesh(tapGeo, keep(new THREE.MeshStandardMaterial({ map: notaTex, side: THREE.DoubleSide, roughness: 0.7 })));
  tapete.position.set(0, -1.12, -0.05);
  tapete.rotation.x = -Math.PI / 2 + 0.72;
  tapete.visible = false;
  root.add(tapete);

  // Roupas das datas comemorativas (mesmos ids de lib/temas.js). hand:false esconde a moeda.
  const outfits = {};
  const hat = group(pig, -0.18, 0.9, 0.05);
  hat.rotation.z = 0.28;
  const wear = (id, build, hand = true) => {
    const g = group(id === 'black' || id === 'anonovo' || id === 'carnaval' || id === 'pais' || id === 'independencia' ? pig : hat);
    build(g);
    g.visible = false;
    outfits[id] = { g, hand };
  };
  const stripes = (a, b) =>
    keep(
      canvasTex(64, 256, x => {
        for (let i = 0; i < 8; i++) {
          x.fillStyle = i % 2 ? a : b;
          x.fillRect(0, i * 32, 64, 32);
        }
      })
    );
  const party = (g, a, b) => {
    G(new THREE.ConeGeometry(0.42, 0.95, 32), keep(new THREE.MeshPhysicalMaterial({ map: stripes(a, b), roughness: 0.4, clearcoat: 0.6 })), 0, 0.5, 0, g);
    G(new THREE.SphereGeometry(0.12, 16, 12), phys('#facc15'), 0, 1.0, 0, g);
  };
  const glasses = (g, mat, dark) => {
    for (const s of [-1, 1]) {
      if (dark) G(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 24), mat, s * 0.33, 0.28, 0.97, g).rotation.x = Math.PI / 2;
      else G(new THREE.TorusGeometry(0.16, 0.03, 10, 32), mat, s * 0.33, 0.28, 0.95, g);
    }
    G(new THREE.CylinderGeometry(0.022, 0.022, 0.32, 8), mat, 0, 0.3, 0.99, g).rotation.z = Math.PI / 2;
  };
  const heart = (g, x, y, z, s, color) => {
    const h = group(g, x, y, z);
    h.scale.setScalar(s);
    const m = phys(color);
    for (const k of [-1, 1]) G(new THREE.SphereGeometry(0.12, 16, 12), m, k * 0.09, 0.05, 0, h);
    const c = G(new THREE.ConeGeometry(0.17, 0.26, 20), m, 0, -0.1, 0, h);
    c.rotation.z = Math.PI;
    return h;
  };
  wear('niver', g => party(g, '#a78bfa', '#f472b6'), false);
  wear('app', g => party(g, '#10b981', '#facc15'), false);
  wear(
    'anonovo',
    g => {
      glasses(g, M.gold);
      const t = group(g, -0.18, 0.9, 0.05);
      t.rotation.z = 0.28;
      const blk = phys('#111827', { roughness: 0.3 });
      G(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 40), blk, 0, 0.05, 0, t);
      G(new THREE.CylinderGeometry(0.4, 0.42, 0.72, 40), blk, 0, 0.43, 0, t);
      G(new THREE.CylinderGeometry(0.425, 0.425, 0.12, 40), M.gold, 0, 0.16, 0, t);
    },
    false
  );
  wear('carnaval', g => {
    const m = phys('#a855f7', { metalness: 0.4 });
    glasses(g, m, true);
    const p = G(new THREE.ConeGeometry(0.06, 0.6, 12), phys('#facc15'), 0.62, 0.62, 0.8, g);
    p.rotation.z = -0.5;
  });
  wear('pascoa', g => {
    for (const s of [-1, 1]) {
      const e = group(g, s * 0.22, 0.1, 0);
      e.rotation.z = -s * 0.2;
      G(new THREE.SphereGeometry(0.16, 20, 14), std('#f8fafc', { roughness: 0.8 }), 0, 0.45, 0, e).scale.set(0.8, 2.6, 0.5);
      G(new THREE.SphereGeometry(0.08, 16, 12), M.earIn, 0, 0.45, 0.06, e).scale.set(0.8, 3.2, 0.3);
    }
  });
  wear('trabalho', g => {
    const y = phys('#facc15', { roughness: 0.3 });
    G(new THREE.SphereGeometry(0.55, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), y, 0, 0.05, 0, g);
    G(new THREE.CylinderGeometry(0.66, 0.66, 0.05, 40), phys('#eab308'), 0, 0.05, 0, g);
  });
  wear('maes', g => {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      G(new THREE.SphereGeometry(0.11, 14, 10), phys('#f472b6'), 0.55 + Math.cos(a) * 0.13, 0.05 + Math.sin(a) * 0.13, 0.2, g);
    }
    G(new THREE.SphereGeometry(0.09, 14, 10), phys('#fde68a'), 0.55, 0.05, 0.24, g);
  });
  wear('namorados', g => {
    heart(g, 0.65, 0.5, 0, 1, '#fb7185');
    heart(g, 0.95, 0.95, -0.1, 0.75, '#f43f5e');
    heart(g, 0.35, 1.1, -0.1, 0.6, '#fda4af');
  });
  wear('junina', g => {
    const palha = std('#e3b04b', { roughness: 0.85 });
    G(new THREE.CylinderGeometry(0.8, 0.8, 0.05, 40), palha, 0, 0.04, 0, g);
    G(new THREE.ConeGeometry(0.42, 0.5, 32), palha, 0, 0.3, 0, g);
    G(new THREE.CylinderGeometry(0.43, 0.43, 0.08, 32), phys('#dc2626', { clearcoat: 0.2 }), 0, 0.1, 0, g);
  });
  wear('pais', g => {
    const b = phys('#1d4ed8');
    for (const s of [-1, 1]) {
      const c = G(new THREE.ConeGeometry(0.13, 0.26, 16), b, s * 0.14, -0.72, 0.72, g);
      c.rotation.z = (s * Math.PI) / 2;
    }
    G(new THREE.SphereGeometry(0.06, 12, 10), phys('#1e3a8a'), 0, -0.72, 0.76, g);
  });
  wear(
    'independencia',
    g => {
      const hand = group(g, 1.05, -0.4, 0.4);
      G(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 8), std('#94a3b8'), 0, 0.55, 0, hand);
      const flag = canvasTex(160, 112, x => {
        x.fillStyle = '#16a34a';
        x.fillRect(0, 0, 160, 112);
        x.fillStyle = '#facc15';
        x.beginPath();
        x.moveTo(80, 10);
        x.lineTo(150, 56);
        x.lineTo(80, 102);
        x.lineTo(10, 56);
        x.fill();
        x.fillStyle = '#1e3a8a';
        x.beginPath();
        x.arc(80, 56, 24, 0, 7);
        x.fill();
      });
      keep(flag);
      G(new THREE.PlaneGeometry(0.7, 0.49), keep(new THREE.MeshStandardMaterial({ map: flag, side: THREE.DoubleSide })), 0.36, 0.9, 0, hand);
    },
    false
  );
  let prop = null;
  wear(
    'criancas',
    g => {
      G(new THREE.SphereGeometry(0.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), phys('#38bdf8'), 0, 0.05, 0, g);
      G(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8), std('#94a3b8'), 0, 0.62, 0, g);
      prop = group(g, 0, 0.72, 0);
      G(new THREE.BoxGeometry(0.7, 0.02, 0.1), phys('#f43f5e'), 0, 0, 0, prop);
    },
    false
  );
  wear('halloween', g => {
    const roxo = phys('#1f1b2e', { roughness: 0.5 });
    G(new THREE.CylinderGeometry(0.75, 0.75, 0.05, 40), roxo, 0, 0.04, 0, g);
    const c = G(new THREE.ConeGeometry(0.42, 1.1, 32), roxo, 0, 0.6, 0, g);
    c.rotation.z = -0.15;
    G(new THREE.CylinderGeometry(0.43, 0.43, 0.09, 32), phys('#f97316'), 0, 0.12, 0, g);
  });
  wear('black', g => glasses(g, phys('#0a0a0a', { roughness: 0.15 }), true), false);
  wear('natal', g => {
    const red = phys('#dc2626', { clearcoat: 0.2, roughness: 0.6 });
    const wh = std('#f8fafc', { roughness: 0.9 });
    const cone = G(new THREE.ConeGeometry(0.5, 1, 32), red, -0.1, 0.55, 0, g);
    cone.rotation.z = 0.25;
    G(new THREE.TorusGeometry(0.48, 0.12, 16, 40), wh, 0, 0.06, 0, g).rotation.x = Math.PI / 2;
    G(new THREE.SphereGeometry(0.14, 16, 12), wh, -0.34, 1.02, 0, g);
  });

  // Estado da animação.
  const S = {
    expr: EXPR.normal,
    outfit: null,
    fat: 1,
    sweat: false,
    tap: 0,
    tapAlvo: 0,
    sq: 0,
    sqV: 0,
    ry: 0,
    rx: 0,
    rz: 0,
    blink: 0,
    nextBlink: 2,
    coinSpin: 0,
    spin: 0,
    flyT: -1,
    flyDir: 1
  };
  const setOutfit = id => {
    for (const k in outfits) outfits[k].g.visible = k === id;
    S.outfit = outfits[id] ? id : null;
  };

  return {
    resize(w, h) {
      R.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    },
    // { mood, outfit, fat, sweat, carpet }
    set({ mood, outfit, fat, sweat, carpet } = {}) {
      if (mood && EXPR[mood]) {
        S.expr = EXPR[mood];
        for (const k in mouth) mouth[k].visible = k === S.expr.mouth;
      }
      if (outfit !== undefined && outfit !== S.outfit) setOutfit(outfit);
      if (fat) S.fat = fat;
      if (sweat !== undefined) S.sweat = sweat;
      if (carpet !== undefined) S.tapAlvo = carpet ? 1 : 0;
    },
    // Um "pulo" de susto, aperto ou pouso: k > 0 estica, k < 0 achata.
    squash(k) {
      S.sqV = k;
    },
    spinCoin() {
      S.coinSpin = Math.PI * 4;
    },
    spin() {
      S.spin = Math.PI * 2;
    },
    coinIn() {
      S.flyT = 0;
      S.flyDir = 1;
    },
    coinOut() {
      S.flyT = 0;
      S.flyDir = -1;
    },
    // Um quadro: dt em segundos, t em segundos e o que o CifraViva sabe agora.
    // m: { look: [x,y] (-1..1), face (direção -1..1), drag (velocidade), walking, hopK, pressing, sleeping, reduced,
    //      talking (a voz está tocando), talk (volume 0..1) }
    frame(dt, t, m = {}) {
      const ex = S.expr;
      for (const k in mouth) mouth[k].visible = k === ex.mouth;
      // Falando (voz ligada): boca aberta que abre e fecha com o volume da voz.
      if (m.talking) {
        for (const k in mouth) mouth[k].visible = k === 'open';
        mouth.open.scale.set(1, 0.25 + Math.min(1, m.talk || 0) * 1.1, 1);
      } else mouth.open.scale.set(1, 1, 1);
      S.sqV += (-S.sq * 190 - S.sqV * 11) * dt;
      S.sq += S.sqV * dt;
      let ly = m.look?.[0] || 0,
        lx = m.look?.[1] || 0;
      if (ex.look) {
        ly = 0.05;
        lx = -0.25;
      }
      if (m.sleeping) ly = lx = 0;
      let tz = 0;
      if (m.drag) tz = clamp(-m.drag * 0.03, -0.6, 0.6);
      if (ex.tilt) tz += ex.tilt;
      if (!m.reduced) tz += Math.sin(t * 0.9) * 0.025;
      S.rz = lerp(S.rz, tz, 0.12);
      S.ry = lerp(S.ry, (m.face || 0) * 0.7 + ly * 0.6, 0.1);
      S.rx = lerp(S.rx, lx * 0.5 + (m.pressing ? 0.35 : 0), 0.15);
      let spinOff = 0;
      if (S.spin > 0) {
        S.spin = Math.max(0, S.spin - dt * 12);
        spinOff = Math.PI * 2 - S.spin;
      }
      root.rotation.set(S.rx, S.ry + spinOff, S.rz);
      const br = m.sleeping ? Math.sin(t * 1.3) * 0.03 : Math.sin(t * 1.8) * 0.012;
      const f = S.fat;
      pig.scale.set((1 - S.sq * 0.5 + br * 0.3) * f, 1 + S.sq + br, (1 - S.sq * 0.5 + br * 0.3) * f);
      pig.position.y = 1.07 * (S.sq + br);
      // Pernas e braços.
      legs.forEach((g, i) => {
        const ph = i % 3 === 0 ? 1 : -1;
        g.rotation.x = m.walking ? Math.sin((m.hopK || 0) * Math.PI * 4) * 0.5 * ph : m.dangling ? Math.sin(t * 9 + i) * 0.35 + 0.2 : 0;
      });
      let aR = 0.5,
        aL = -0.5,
        axR = 0,
        axL = 0;
      if (ex.arm === 'up') {
        aR = 2.5 + Math.sin(t * 10) * 0.2;
        aL = -2.5 - Math.sin(t * 10) * 0.2;
      } else if (ex.arm === 'chin') {
        aL = -1.7;
        axL = -0.9;
      }
      if (m.dangling) {
        aR = 1.6 + Math.sin(t * 12) * 0.3;
        aL = -1.6 - Math.sin(t * 12 + 1) * 0.3;
      }
      if (m.pressing) {
        axR = axL = -1.1;
        aR = 0.3;
        aL = -0.3;
      }
      if (m.waving) aR = 0.5 + Math.max(0, Math.sin(t * 7)) * 1.4;
      arms[1].rotation.z = lerp(arms[1].rotation.z, aR, 0.18);
      arms[0].rotation.z = lerp(arms[0].rotation.z, aL, 0.18);
      arms[1].rotation.x = lerp(arms[1].rotation.x, axR, 0.18);
      arms[0].rotation.x = lerp(arms[0].rotation.x, axL, 0.18);
      tail.rotation.x = Math.sin(t * (m.walking ? 14 : 3)) * 0.4;
      if (prop) prop.rotation.y = t * 9;
      // Moeda: gira às vezes; some quando a roupa usa a mão.
      const handFree = !S.outfit || outfits[S.outfit].hand;
      if (S.coinSpin > 0) {
        const s = Math.min(S.coinSpin, dt * 14);
        S.coinSpin -= s;
        coin.rotation.z += s;
      } else if (!m.reduced && Math.sin(t * 0.37) > 0.995) S.coinSpin = Math.PI * 2;
      if (S.flyT >= 0) {
        S.flyT += dt / 0.75;
        const k = Math.min(1, S.flyT);
        const p0 = new THREE.Vector3();
        coinHold.getWorldPosition(p0);
        pig.worldToLocal(p0);
        const p1 = new THREE.Vector3(0, 0.95, -0.05);
        const a = S.flyDir > 0 ? p0 : p1;
        const b = S.flyDir > 0 ? p1 : new THREE.Vector3(1.6, 1.8, 0.4);
        fly.visible = true;
        fly.position.lerpVectors(a, b, k);
        fly.position.y += Math.sin(k * Math.PI) * 0.9;
        fly.rotation.set(Math.PI / 2, k * 8, 0);
        const sc = S.flyDir > 0 ? (k > 0.85 ? (1 - k) / 0.15 : 1) : k < 0.15 ? k / 0.15 : 1 - k * 0.6;
        fly.scale.setScalar(Math.max(0.01, sc));
        if (k >= 1) {
          S.flyT = -1;
          fly.visible = false;
          S.sqV = -3;
        }
      }
      coin.visible = handFree && !(S.flyT >= 0 && S.flyDir > 0);
      // Olhos e sobrancelhas.
      S.nextBlink -= dt;
      if (S.nextBlink < 0) {
        S.blink = 0.14;
        S.nextBlink = 2.5 + Math.random() * 3;
      }
      S.blink = Math.max(0, S.blink - dt);
      const blinkS = S.blink > 0 ? 0.12 : 1;
      const eye = m.sleeping ? 'closed' : ex.eye;
      for (const e of eyes) {
        const ball = eye === 'ball' || eye === 'half';
        e.ball.visible = ball;
        e.arc.visible = eye === 'arc';
        e.arc.rotation.z = ex.flip ? Math.PI : 0;
        e.line.visible = eye === 'closed';
        const es = ex.es || 1;
        e.ball.scale.set(es, es * (eye === 'half' ? 0.45 : 1) * blinkS, es * 0.6);
        e.hl.visible = ball && blinkS === 1 && eye !== 'half';
        e.g.position.x = e.bx + ly * 0.07;
        e.g.position.y = 0.28 - lx * 0.07;
        e.brow.visible = ex.brow > 0;
        e.brow.position.y = ex.brow === 2 ? 0.24 : 0.2;
        e.brow.rotation.z = Math.PI / 2 + (ex.brow === 1 ? e.s * 0.35 : ex.brow === 2 ? -e.s * 0.15 : 0);
      }
      sweat.visible = S.sweat;
      if (S.sweat) sweat.position.y = 0.55 - ((t * 0.25) % 0.3);
      // Tapete (nota de R$ 100) balançando.
      S.tap = lerp(S.tap, S.tapAlvo, 0.12);
      if (S.tap > 0.01) {
        tapete.visible = true;
        tapete.scale.setScalar(S.tap);
        const pa = tapGeo.attributes.position.array;
        for (let i = 0; i < pa.length; i += 3) {
          const x = tapBase[i],
            y = tapBase[i + 1];
          pa[i + 2] = Math.sin(x * 2.4 - t * 5) * 0.07 * (Math.abs(x) / 1.42) + Math.sin(y * 3 + t * 3) * 0.02;
        }
        tapGeo.attributes.position.needsUpdate = true;
        tapGeo.computeVertexNormals();
        tapete.rotation.z = Math.sin(t * 1.4) * 0.04;
      } else tapete.visible = false;
      // Com o tapete, a câmera desce um pouco para a nota caber; quem chama compensa na tela.
      const cs = S.tap * 0.42;
      cam.position.y = 0.74 - cs;
      cam.lookAt(0, 0.74 - cs, 0);
      R.render(scene, cam);
      return { camShift: cs };
    },
    dispose() {
      for (const x of own) x.dispose?.();
      scene.environment?.dispose?.();
      R.dispose();
    }
  };
}
