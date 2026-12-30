// Regras do Cifra vivo (3D), sem tela: onde ele pousa, onde o balão fica e os quadros com
// gráfico que ele monta na hora ("mostra meus gastos por categoria"). Tudo com os números
// que o app já calcula (facts do useCifra), sem IA.
import { brl } from './finance';
import { nameKey } from './text';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mesCurto = month => MESES[Number(String(month).slice(5, 7)) - 1] || String(month);

// rects: [{ left, top, right, bottom }]. Superfície logo abaixo dos pés (x, y), dentro de `tol`
// px para cima. Devolve o índice da mais próxima, ou -1.
export function surfaceBelow(rects, x, y, tol = 6) {
  let best = -1;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (x > r.left + 8 && x < r.right - 8 && r.top >= y - tol && (best < 0 || r.top < rects[best].top)) best = i;
  }
  return best;
}

// Onde o Cifra mora numa tela nova: no canto direito do card visível mais alto que deixa espaço
// para ele acima (minTop) e não fica escondido embaixo (maxTop). Devolve { i, dx } ou null.
export function homeSpot(rects, { minTop = 110, maxTop = 600, width = 150 } = {}) {
  let best = -1;
  rects.forEach((r, i) => {
    if (r.top < minTop || r.top > maxTop || r.right - r.left < width * 0.9) return;
    if (best < 0 || r.top < rects[best].top - 4 || (Math.abs(r.top - rects[best].top) <= 4 && r.right > rects[best].right)) best = i;
  });
  if (best < 0) return null;
  const r = rects[best];
  return { i: best, dx: Math.max(width / 2, r.right - r.left - Math.min(70, (r.right - r.left) / 2)) };
}

// Balão ao lado do Cifra (o lado com mais espaço); sem espaço dos lados, em cima ou embaixo.
// pig: { x, y, w, h } (canto de cima à esquerda do desenho). Devolve { x, y, side, tail }.
export function balloonSpot(pig, { bw, bh }, { vw, vh, top = 8, bottom = 8 }) {
  const headY = pig.y + pig.h * 0.42;
  const left = pig.x + pig.w * 0.2;
  const right = vw - (pig.x + pig.w * 0.8);
  const clampY = y => Math.max(top, Math.min(vh - bh - bottom, y));
  if (Math.max(left, right) >= bw + 10) {
    const side = right >= left ? 'l' : 'r';
    const x = side === 'l' ? pig.x + pig.w * 0.8 + 6 : pig.x + pig.w * 0.2 - bw - 6;
    const y = clampY(headY - Math.min(bh / 2, 60));
    return { x, y, side, tail: Math.max(12, Math.min(bh - 24, headY - y - 7)) };
  }
  const x = Math.max(8, Math.min(vw - bw - 8, pig.x + pig.w / 2 - bw / 2));
  let y = pig.y + pig.h * 0.3 - bh - 6;
  let side = 'u';
  if (y < top) {
    y = pig.y + pig.h * 0.95;
    side = 'd';
  }
  return { x, y: Math.max(top, Math.min(vh - bh - bottom, y)), side, tail: Math.max(14, Math.min(bw - 28, pig.x + pig.w / 2 - x - 7)) };
}

// "mostra meus gastos por categoria", "gráfico do patrimônio", "compara meus investimentos".
// Devolve o tipo de quadro ou null. (Pedido para abrir/ir para a aba fica com a navegação.)
export function parseQuadro(input) {
  const t = nameKey(input);
  if (!/\b(mostra|mostre|mostrar|me mostra|ver|veja|quero ver|grafico|graficos|quadro|compara|comparar|desenha)\b/.test(t)) return null;
  if (/\b(abre|abrir|abra|ir para|ir pra|vai para|vai pra|leva)\b/.test(t)) return null;
  if (/provent|dividend|renda passiva|rendimentos dos fii/.test(t)) return 'proventos';
  if (/patrimon|evolu|cresc|investido ao longo/.test(t)) return 'patrimonio';
  if (/carteira|investimento|distribui|divisao|buckets?\b/.test(t)) return 'carteira';
  if (/gast|categori|despes|onde (mais )?gasto/.test(t)) return 'gastos';
  return null;
}

// Monta o quadro com os números do app. tipo: 'barras' (horizontal), 'linha' ou 'colunas'.
export function quadroData(kind, f = {}) {
  if (kind === 'gastos') {
    const cats = (f.categories || []).filter(c => c.value > 0).slice(0, 7);
    if (!cats.length) return null;
    const total = cats.reduce((s, c) => s + c.value, 0);
    return {
      kind,
      tipo: 'barras',
      titulo: 'Gastos do mês por categoria',
      destaque: brl(total),
      resumo: `${cats[0].label} é onde mais sai (${Math.round(cats[0].pct)}%).`,
      itens: cats.map(c => ({ label: c.label, value: c.value, color: c.color })),
      aba: 'gastos'
    };
  }
  if (kind === 'patrimonio') {
    const pts = (f.timeline || []).slice(-12);
    if (pts.length < 2) return null;
    const first = pts[0].balance,
      last = pts[pts.length - 1].balance;
    const diff = last - first;
    return {
      kind,
      tipo: 'linha',
      titulo: 'Evolução do patrimônio investido',
      destaque: brl(last),
      resumo: `${diff >= 0 ? '+' : '−'} ${brl(Math.abs(diff))} desde ${mesCurto(pts[0].month)}.`,
      itens: pts.map(p => ({ label: mesCurto(p.month), value: p.balance })),
      aba: 'evolucao'
    };
  }
  if (kind === 'proventos') {
    const cal = (f.proventos?.calendar || []).filter(m => m.total > 0 || m.current);
    const show = cal.slice(-7);
    if (!show.some(m => m.total > 0)) return null;
    const monthly = f.proventos?.passive?.monthly || 0;
    return {
      kind,
      tipo: 'colunas',
      titulo: 'Proventos por mês',
      destaque: `${brl(monthly)}/mês`,
      resumo: 'Os meses claros são previsão (estimativa, não promessa).',
      itens: show.map(m => ({ label: mesCurto(m.month), value: m.total, previsto: m.expected > 0 && m.received === 0 })),
      aba: 'acoes'
    };
  }
  if (kind === 'carteira') {
    const bs = (f.buckets || []).filter(b => b.kind !== 'account' && Number(b.balance) > 0).sort((a, b) => b.balance - a.balance);
    if (!bs.length) return null;
    return {
      kind,
      tipo: 'barras',
      titulo: 'Onde está o seu dinheiro investido',
      destaque: brl(f.invested || bs.reduce((s, b) => s + b.balance, 0)),
      resumo: `${bs[0].name} é o maior pedaço${bs[0].share != null ? ` (${String(bs[0].share).replace('.', ',')}%)` : ''}.`,
      itens: bs.slice(0, 7).map(b => ({ label: b.name, value: b.balance })),
      aba: 'investimentos'
    };
  }
  return null;
}

// Frase do Cifra junto com o quadro.
export function quadroAnswer(kind, f) {
  const q = quadroData(kind, f);
  if (!q) {
    const falta = {
      gastos: 'Ainda não tem gasto lançado neste mês para eu desenhar.',
      patrimonio: 'Preciso de pelo menos dois meses de histórico para desenhar a evolução.',
      proventos: 'Ainda não achei proventos dos seus FIIs e ações para desenhar.',
      carteira: 'Ainda não tem investimento com saldo para eu desenhar.'
    }[kind];
    return { text: falta || 'Não consegui montar esse quadro.', mood: 'pensando' };
  }
  return { text: `Montei este quadro com os números do app. ${q.resumo}`, mood: 'feliz', quadro: q, goTo: q.aba };
}

// O navegador consegue desenhar em 3D? Se não, o app usa a faixa e o Cifra de sempre.
let webgl = null;
// Placa de vídeo "de mentira" (desenho pelo processador): o 3D fica pesado e trava o app.
// Nesse caso o Cifra volta para a versão 2D.
export function isSoftwareRenderer(name) {
  return /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/i.test(String(name || ''));
}
function softwareGL(gl) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return isSoftwareRenderer(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
}

export function hasWebGL() {
  if (webgl != null) return webgl;
  try {
    const c = document.createElement('canvas');
    const gl = window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'));
    webgl = Boolean(gl) && !softwareGL(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}
