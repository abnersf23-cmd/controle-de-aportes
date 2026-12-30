import { describe, expect, it } from 'vitest';
import { balloonSpot, homeSpot, isSoftwareRenderer, mesCurto, parseQuadro, quadroAnswer, quadroData, surfaceBelow } from './cifraViva';

const r = (left, top, right, bottom) => ({ left, top, right, bottom });

describe('surfaceBelow', () => {
  const rects = [r(0, 300, 400, 400), r(0, 500, 400, 600), r(500, 200, 900, 300)];
  it('acha o card logo abaixo dos pés', () => {
    expect(surfaceBelow(rects, 100, 250)).toBe(0);
    expect(surfaceBelow(rects, 100, 450)).toBe(1);
    expect(surfaceBelow(rects, 700, 100)).toBe(2);
  });
  it('sem nada embaixo devolve -1 (aí entra o tapete de R$ 100)', () => {
    expect(surfaceBelow(rects, 450, 100)).toBe(-1);
    expect(surfaceBelow(rects, 100, 700)).toBe(-1);
  });
  it('ignora a borda do card', () => {
    expect(surfaceBelow(rects, 3, 250)).toBe(-1);
  });
});

describe('homeSpot', () => {
  it('escolhe o card mais alto com espaço, no canto direito', () => {
    const s = homeSpot([r(0, 60, 300, 160), r(0, 200, 300, 300), r(320, 200, 620, 300)], { width: 150 });
    expect(s.i).toBe(2);
    expect(s.dx).toBe(230);
  });
  it('sem card na tela devolve null', () => {
    expect(homeSpot([r(0, 900, 300, 1000)], { maxTop: 600 })).toBeNull();
  });
});

describe('balloonSpot', () => {
  it('fica do lado com mais espaço', () => {
    const b = balloonSpot({ x: 100, y: 300, w: 150, h: 188 }, { bw: 300, bh: 100 }, { vw: 1200, vh: 800 });
    expect(b.side).toBe('l');
    expect(b.x).toBeGreaterThan(200);
  });
  it('em tela estreita vai para cima', () => {
    const b = balloonSpot({ x: 100, y: 400, w: 150, h: 188 }, { bw: 300, bh: 100 }, { vw: 360, vh: 800 });
    expect(b.side).toBe('u');
    expect(b.y).toBeLessThan(400);
  });
  it('não sai da tela', () => {
    const b = balloonSpot({ x: 900, y: 700, w: 150, h: 188 }, { bw: 300, bh: 200 }, { vw: 1200, vh: 800 });
    expect(b.y + 200).toBeLessThanOrEqual(792);
  });
});

describe('parseQuadro', () => {
  it('entende pedidos de mostrar', () => {
    expect(parseQuadro('mostra meus gastos por categoria')).toBe('gastos');
    expect(parseQuadro('Mostra a evolução do patrimônio')).toBe('patrimonio');
    expect(parseQuadro('gráfico dos proventos')).toBe('proventos');
    expect(parseQuadro('compara meus investimentos')).toBe('carteira');
  });
  it('abrir a aba continua sendo navegação', () => {
    expect(parseQuadro('abre gastos')).toBeNull();
    expect(parseQuadro('vai para a evolução')).toBeNull();
  });
  it('frase sem pedido de mostrar não vira quadro', () => {
    expect(parseQuadro('gastei 20 no uber')).toBeNull();
  });
});

describe('quadroData', () => {
  const facts = {
    categories: [
      { label: 'Família', value: 300, pct: 60, color: '#f00' },
      { label: 'Pet', value: 200, pct: 40, color: '#0f0' }
    ],
    timeline: [
      { month: '2026-10', balance: 1000 },
      { month: '2026-11', balance: 1200 },
      { month: '2026-12', balance: 1500 }
    ],
    proventos: {
      passive: { monthly: 30 },
      calendar: [
        { month: '2026-11', total: 28, received: 28, expected: 0 },
        { month: '2026-12', total: 30, received: 30, expected: 0, current: true },
        { month: '2027-01', total: 31, received: 0, expected: 31 }
      ]
    },
    invested: 1500,
    buckets: [
      { name: 'Tesouro', kind: 'fixed', balance: 900, share: 60 },
      { name: 'Conta', kind: 'account', balance: 2000 },
      { name: 'MXRF11', kind: 'stocks', balance: 600, share: 40 }
    ]
  };
  it('gastos por categoria', () => {
    const q = quadroData('gastos', facts);
    expect(q.tipo).toBe('barras');
    expect(q.itens.map(i => i.value)).toEqual([300, 200]);
    expect(q.resumo).toContain('Família');
  });
  it('evolução do patrimônio', () => {
    const q = quadroData('patrimonio', facts);
    expect(q.itens.map(i => i.label)).toEqual(['out', 'nov', 'dez']);
    expect(q.resumo).toContain('500');
  });
  it('proventos marcam previsão', () => {
    const q = quadroData('proventos', facts);
    expect(q.itens.at(-1)).toMatchObject({ label: 'jan', previsto: true });
  });
  it('carteira ignora a conta corrente', () => {
    const q = quadroData('carteira', facts);
    expect(q.itens.map(i => i.label)).toEqual(['Tesouro', 'MXRF11']);
  });
  it('sem dados explica em vez de desenhar', () => {
    const a = quadroAnswer('gastos', {});
    expect(a.quadro).toBeUndefined();
    expect(a.text).toMatch(/Ainda não/);
  });
  it('resposta com quadro aponta a aba', () => {
    expect(quadroAnswer('patrimonio', facts)).toMatchObject({ goTo: 'evolucao', mood: 'feliz' });
  });
});

it('mesCurto', () => {
  expect(mesCurto('2026-03')).toBe('mar');
});

describe('isSoftwareRenderer', () => {
  it('reconhece desenho sem placa de vídeo', () => {
    expect(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe(true);
    expect(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer('Microsoft Basic Render Driver')).toBe(true);
  });
  it('aceita placa de vídeo de verdade', () => {
    expect(isSoftwareRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
    expect(isSoftwareRenderer('ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11)')).toBe(false);
  });
});
