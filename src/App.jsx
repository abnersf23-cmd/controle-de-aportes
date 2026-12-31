import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  BellRing,
  Bot,
  FileSpreadsheet,
  Sparkles,
  Calculator,
  CalendarCheck,
  CalendarRange,
  Database,
  Home,
  Landmark,
  LineChart,
  Milestone,
  Moon,
  Palette,
  Receipt,
  Search,
  Settings,
  Settings2,
  Sun,
  TrendingUp,
  Wallet,
  PieChart,
  PiggyBank,
  UserRound
} from 'lucide-react';
import { db } from '@/db/database';
import useFinanceData from '@/hooks/useFinanceData';
import useAccountSync from '@/hooks/useAccountSync';
import useAutoBackup from '@/hooks/useAutoBackup';
import useMonthClose from '@/hooks/useMonthClose';
import usePatrimonySnapshot from '@/hooks/usePatrimonySnapshot';
import CommandPalette from '@/components/CommandPalette';
import TopTools from '@/components/top/TopTools';
import Reminders from '@/components/top/Reminders';
import Retrospectiva from '@/pages/Retrospectiva';
import AjudanteIR from '@/pages/AjudanteIR';
import Lembretes from '@/pages/Lembretes';
import Inicio from '@/pages/Inicio';
import Painel from '@/pages/Painel';
import Investimentos from '@/pages/Investimentos';
import Acoes from '@/pages/Acoes';
import Saques from '@/pages/Saques';
import GastosMensais from '@/pages/GastosMensais';
import MesFerias from '@/pages/MesFerias';
import Aportes from '@/pages/Aportes';
import Relatorio from '@/pages/Relatorio';
import Evolucao from '@/pages/Evolucao';
import Bucket from '@/pages/Bucket';
import Fechamento from '@/pages/Fechamento';
import Gerenciar from '@/pages/Gerenciar';
import Projecao from '@/pages/Projecao';
import PlanoAporte from '@/pages/PlanoAporte';
import Simuladores, { SIMULATORS } from '@/pages/Simuladores';
import Backup from '@/pages/Backup';
import Boasvindas from '@/pages/Boasvindas';
import ContaCorrente from '@/pages/ContaCorrente';
import Aparencia from '@/pages/Aparencia';
import { findAccount } from '@/lib/account';
import { brl, bucketBalance, monthKey } from '@/lib/finance';
import { investmentsOf } from '@/hooks/useInvestments';
import CountUp from '@/components/ui/CountUp';
import CifraDock from '@/components/cifra/CifraDock';
import CifraStrip from '@/components/cifra/CifraStrip';
import CifraViva from '@/components/cifra/CifraViva';
import { CifraProvider, useCifra } from '@/components/cifra/CifraContext';
import CifraWatch from '@/components/cifra/CifraWatch';
import ThemeDeco from '@/components/cifra/ThemeDeco';
import Perfil from '@/pages/Perfil';
import CifraConfig from '@/pages/CifraConfig';
import useCifraFacts from '@/hooks/useCifra';

// Todas as telas. O menu mostra só 5 seções (mais Configurações embaixo); as telas de uma
// seção aparecem como abas no topo dela. Os endereços antigos (#evolucao, #saques...) continuam valendo.
const PAGES = [
  { id: 'inicio', label: 'Início', icon: Home, Component: Painel, keywords: 'resumo saldo patrimônio gráfico meta' },
  { id: 'investimentos', label: 'Investimentos', icon: TrendingUp, Component: Investimentos, keywords: 'carteira buckets plano divisão' },
  { id: 'carteira', label: 'Metas e assistente', icon: Wallet, Component: Inicio, keywords: 'aporte sobra assistente carteira metas' },
  { id: 'conta', label: 'Conta corrente', icon: Landmark, Component: ContaCorrente, keywords: 'saldo extrato salário vale gasto rápido calendário' },
  { id: 'gastos', label: 'Gastos mensais', icon: CalendarRange, Component: GastosMensais, keywords: 'contas planilha vale pagamento orçamento vencimento' },
  { id: 'ferias', label: 'Mês de férias', icon: CalendarRange, Component: MesFerias, keywords: 'férias mês atípico 13º vender dias adicional noturno separar' },
  { id: 'aportes', label: 'Aportes', icon: PiggyBank, Component: Aportes, keywords: 'aportar sobra quanto aportar simulador plano do mês assistente' },
  { id: 'acoes', label: 'FIIs e Ações', icon: TrendingUp, Component: Acoes, keywords: 'dividendos cotação compra venda' },
  { id: 'saques', label: 'Saques e gastos', icon: Receipt, Component: Saques, keywords: 'retirada' },
  { id: 'evolucao', label: 'Evolução', icon: Milestone, Component: Evolucao, keywords: 'patrimônio histórico linha do tempo progresso gráfico marcos' },
  { id: 'fechamento', label: 'Fechamento do mês', icon: CalendarCheck, Component: Fechamento, keywords: 'resumo imprimir pdf' },
  { id: 'relatorio', label: 'Relatório', icon: BarChart3, Component: Relatorio, keywords: 'evolução csv lançamentos' },
  { id: 'projecao', label: 'Projeção', icon: LineChart, Component: Projecao, keywords: 'futuro crescimento inflação metas milhão' },
  {
    id: 'retrospectiva',
    label: 'Retrospectiva',
    icon: Sparkles,
    Component: Retrospectiva,
    keywords: 'ano retrospectiva resumo do ano quanto aportei rendeu 2026'
  },
  { id: 'ir', label: 'Ajudante do IR', icon: FileSpreadsheet, Component: AjudanteIR, keywords: 'imposto de renda declaração bens e direitos receita irpf' },
  { id: 'simuladores', label: 'Simuladores', icon: Calculator, Component: Simuladores, keywords: 'aposentadoria consignado comparador antecipar juros' },
  { id: 'gerenciar', label: 'Ativos', icon: Settings2, Component: Gerenciar, keywords: 'gerenciar buckets taxas percentuais' },
  { id: 'plano', label: 'Plano de aporte', icon: PieChart, Component: PlanoAporte, keywords: 'divisão percentuais aporte mensal valor' },
  { id: 'backup', label: 'Backup', icon: Database, Component: Backup, keywords: 'exportar importar senha' },
  { id: 'aparencia', label: 'Aparência', icon: Palette, Component: Aparencia, keywords: 'tema claro escuro animações datas comemorativas natal festa' },
  { id: 'perfil', label: 'Perfil', icon: UserRound, Component: Perfil, keywords: 'nome aniversário perfil' },
  { id: 'lembretes', label: 'Lembretes', icon: BellRing, Component: Lembretes, keywords: 'notificação aviso windows vencimento lembrete salário' },
  { id: 'cifra', label: 'Cifra', icon: Bot, Component: CifraConfig, keywords: 'assistente ia inteligência artificial chave api teto agente cfo' },
  // #bucket/<id> é a página de um bucket (abre pela seção Investimentos).
  { id: 'bucket', label: 'Bucket', icon: Wallet, Component: Bucket }
];
const readHash = () => window.location.hash.slice(1).split('/');
// Seções do menu. `has` diz se a tela atual pertence à seção; `tabs` são as abas do topo.
const SECTIONS = [
  { id: 'inicio', label: 'Início', icon: Home, go: 'inicio', has: t => t === 'inicio' },
  { id: 'conta', label: 'Conta corrente', icon: Landmark, go: 'conta', has: t => t === 'conta' || t === 'saques' },
  { id: 'gastos', label: 'Gastos mensais', icon: CalendarRange, go: 'gastos', has: t => t === 'gastos' || t === 'ferias' },
  { id: 'aportes', label: 'Aportes', icon: PiggyBank, go: 'aportes', has: t => t === 'aportes' },
  {
    id: 'investimentos',
    label: 'Investimentos',
    icon: TrendingUp,
    go: 'investimentos',
    has: t => t === 'acoes' || t === 'bucket' || t === 'investimentos' || t === 'carteira'
  },
  {
    id: 'analises',
    label: 'Análises',
    icon: BarChart3,
    go: 'evolucao',
    has: t => ['evolucao', 'fechamento', 'relatorio', 'projecao', 'simuladores', 'retrospectiva', 'ir'].includes(t),
    tabs: ['evolucao', 'fechamento', 'relatorio', 'projecao', 'simuladores', 'retrospectiva', 'ir']
  }
];
const CONFIG = {
  id: 'config',
  label: 'Configurações',
  icon: Settings,
  go: 'gerenciar',
  has: t => ['gerenciar', 'plano', 'backup', 'aparencia', 'perfil', 'lembretes', 'cifra'].includes(t),
  tabs: ['gerenciar', 'plano', 'backup', 'aparencia', 'perfil', 'lembretes', 'cifra']
};
const MOBILE = SECTIONS;

// Faixa do Cifra no topo, só nas telas que não marcam o lugar dela abaixo do título.
function CifraFallback() {
  const c = useCifra();
  return c && c.slots.length === 0 && !c.viva ? (
    <div className="mb-4">
      <CifraStrip />
    </div>
  ) : null;
}

const readTab = () => {
  const t = readHash()[0];
  return PAGES.some(p => p.id === t) ? t : 'inicio';
};
// Abas do topo de uma seção (Análises, Configurações, Investimentos).
function SectionTabs({ items, active, goTo }) {
  return (
    <nav aria-label="Abas da seção" className="mb-5 flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-1 print:hidden">
      {items.map(i => (
        <button
          key={i.go}
          onClick={() => goTo(i.go)}
          aria-current={active(i) ? 'page' : undefined}
          className={`min-h-[36px] whitespace-nowrap rounded-lg px-3.5 text-[13px] font-semibold transition ${active(i) ? 'bg-accent/15 text-accent' : 'text-muted hover:text-ink'}`}
        >
          {i.label}
        </button>
      ))}
    </nav>
  );
}

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  // O Cifra também muda o tema ("liga o tema escuro"): o botão acompanha.
  useEffect(() => {
    const sync = e => e.detail?.key === 'tema' && setDark(e.detail.on);
    window.addEventListener('preferencia-de-tela', sync);
    return () => window.removeEventListener('preferencia-de-tela', sync);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('tema', dark ? 'escuro' : 'claro');
    } catch {
      /* sem localStorage: só não lembra o tema */
    }
  }, [dark]);
  return (
    <button onClick={() => setDark(d => !d)} className="btn-ghost" title="Alternar tema">
      {dark ? <Sun size={18} /> : <Moon size={18} />}
      <span className="lg:inline hidden">{dark ? 'Tema claro' : 'Tema escuro'}</span>
    </button>
  );
}

export default function App() {
  const onboarded = useLiveQuery(async () => (await db.settings.get('onboarded'))?.value || (await db.buckets.count()) > 0, []);
  const data = useFinanceData();
  const [tab, setTab] = useState(readTab);
  const [sub, setSub] = useState(() => readHash()[1]);
  const [search, setSearch] = useState(false);
  // Cifra: números do app num objeto só (o estado da conversa fica no CifraProvider).
  const facts = useCifraFacts(data);
  const month = monthKey();
  const bills = useLiveQuery(async () => (await db.expenses.where('month').equals(month).first())?.items || [], [month]);
  useAutoBackup(!!onboarded);
  useMonthClose(!!onboarded);
  usePatrimonySnapshot(data, !!onboarded);
  useAccountSync(!!onboarded);
  useEffect(() => {
    const onHash = () => {
      setTab(readTab());
      setSub(readHash()[1]);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // Ctrl+K (ou ⌘K no Mac) abre a busca rápida de qualquer tela.
  useEffect(() => {
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch(v => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Pede ao navegador para não apagar o banco sozinho quando faltar espaço.
  useEffect(() => {
    navigator.storage?.persist?.();
  }, []);
  const goTo = id => {
    window.location.hash = id;
    window.scrollTo({ top: 0 });
  };
  const searchItems = useMemo(
    () => [
      ...PAGES.filter(p => p.id !== 'bucket').map(p => ({ group: 'Abas', label: p.label, icon: p.icon, keywords: p.keywords, run: () => goTo(p.id) })),
      ...[
        ['mes', 'Este mês'],
        ['carteira', 'Carteira'],
        ['metas', 'Metas']
      ].map(([id, label]) => ({
        group: 'Carteira',
        label: `Carteira: ${label}`,
        icon: Home,
        keywords: id === 'carteira' ? 'patrimônio líquido dívidas gráfico' : id === 'metas' ? 'reserva emergência meta' : 'previsto realizado saldo fim do mês',
        run: () => goTo(`carteira/${id}`)
      })),
      ...SIMULATORS.map(x => ({ group: 'Simulador', label: x.label, hint: x.hint, icon: Calculator, run: () => goTo(`simuladores/${x.value}`) })),
      ...data.buckets.map(b => ({ group: 'Bucket', label: b.name, emoji: b.icon, run: () => goTo(b.kind === 'stocks' ? 'acoes' : `bucket/${b.id}`) })),
      ...data.stocks.map(st => ({ group: 'Ativo', label: st.ticker, hint: st.name, emoji: '📈', run: () => goTo('acoes') })),
      ...(bills || [])
        .filter(i => String(i.name || '').trim())
        .map(i => ({ group: 'Conta', label: i.name, hint: 'Gastos mensais', emoji: '🧾', run: () => goTo('gastos') }))
    ],
    [data.buckets, data.stocks, bills]
  );

  if (onboarded === undefined || (onboarded && data.loading))
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-line border-t-accent" />
      </div>
    );
  if (!onboarded) return <Boasvindas />;

  const page = PAGES.find(p => p.id === tab);
  const Page = page.Component;
  const account = findAccount(data.buckets);
  // Mesmo cálculo do Início e de Investimentos (FIIs e Ações a preço de mercado).
  const invested = investmentsOf(data).total;
  const accountBalance = account ? bucketBalance(account, data.records, data.extras, data.withdrawals).balance : 0;
  const section = [...SECTIONS, CONFIG].find(x => x.has(tab, sub)) || SECTIONS[0];
  const label = id => PAGES.find(p => p.id === id)?.label;
  // Investimentos: Visão geral, FIIs e Ações e a página de cada bucket.
  const investTabs = [
    { go: 'investimentos', label: 'Visão geral' },
    ...(data.buckets.some(b => b.kind === 'stocks') ? [{ go: 'acoes', label: 'FIIs e Ações' }] : []),
    ...data.buckets.filter(b => b.kind !== 'stocks' && b.kind !== 'account' && !b.archived).map(b => ({ go: `bucket/${b.id}`, label: b.name })),
    { go: 'carteira/metas', label: 'Metas' }
  ];
  const sectionTabs = section.id === 'investimentos' ? investTabs : section.tabs ? section.tabs.map(id => ({ go: id, label: label(id) })) : null;
  const isActiveTab = i => {
    const [t, s2] = i.go.split('/');
    return t === tab && (!s2 || s2 === sub);
  };
  const navButton = (x, mobile = false) => {
    const active = x.id === section.id;
    if (mobile)
      return (
        <button
          key={x.id}
          data-cifra-nav={x.id}
          onClick={() => goTo(x.go)}
          aria-current={active ? 'page' : undefined}
          className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold ${active ? 'text-accent' : 'text-muted'}`}
        >
          <x.icon size={20} />
          {x.label.split(' ')[0]}
        </button>
      );
    return (
      <button
        key={x.id}
        data-cifra-nav={x.id}
        onClick={() => goTo(x.go)}
        aria-current={active ? 'page' : undefined}
        className={`nav-item flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${active ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-surface2 hover:text-ink'}`}
      >
        <x.icon size={18} /> {x.label}
      </button>
    );
  };

  return (
    <CifraProvider facts={facts} ops={data} tab={tab} goTo={goTo}>
      <div className="min-h-screen lg:pl-64 print:pl-0">
        {/* Menu lateral (computador) */}
        <aside className="fixed inset-y-0 left-0 hidden w-64 print:!hidden flex-col gap-4 border-r border-line bg-surface2 p-4 lg:flex">
          <div className="flex items-center gap-2.5 px-2">
            <img src="/favicon.svg" alt="" className="h-9 w-9" />
            <div>
              <p className="font-bold leading-tight">Controle de Aportes</p>
              <p className="text-xs text-faint">versão local · v{__APP_VERSION__}</p>
            </div>
          </div>
          <div className="rounded-xl border border-line bg-surface p-3">
            {account && (
              <>
                <p className="text-xs text-muted">Conta corrente</p>
                <p className={`num mb-1.5 text-base font-bold ${accountBalance < 0 ? 'text-bad' : ''}`}>
                  <CountUp value={brl(accountBalance)} />
                </p>
              </>
            )}
            <p className="text-xs text-muted">{account ? 'Investido' : 'Patrimônio'}</p>
            <p className="num text-base font-bold">
              <CountUp value={brl(invested)} />
            </p>
          </div>
          <CifraWatch />
          <button
            onClick={() => setSearch(true)}
            className="flex w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-muted transition hover:text-ink"
          >
            <Search size={16} /> Buscar<kbd className="ml-auto rounded border border-line px-1.5 text-[10px]">Ctrl K</kbd>
          </button>
          <nav className="flex-1 space-y-1 overflow-y-auto" aria-label="Menu">
            {SECTIONS.map(x => navButton(x))}
          </nav>
          <div className="space-y-1">
            {navButton(CONFIG)}
            <ThemeToggle />
          </div>
        </aside>

        {/* Topo (celular/tablet) */}
        <header className="sticky top-0 z-30 flex print:hidden items-center justify-between border-b border-line bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
            <span className="font-bold">{section.label}</span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setSearch(true)} className="btn-ghost p-2" aria-label="Buscar">
              <Search size={18} />
            </button>
            <button onClick={() => goTo(CONFIG.go)} className="btn-ghost p-2" aria-label="Configurações">
              <Settings size={18} />
            </button>
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 pb-44 pt-6 sm:px-6 lg:pb-28 lg:pt-8">
          <ThemeDeco />
          {/* Olho e sininho: avisos que antes ficavam empilhados aqui agora moram no sininho. */}
          <div className="relative z-30 mb-3 flex justify-end print:hidden">
            <TopTools data={data} tab={tab} goTo={goTo} />
          </div>
          <Reminders data={data} goTo={goTo} />
          {sectionTabs && <SectionTabs items={sectionTabs} active={isActiveTab} goTo={goTo} />}
          <CifraFallback />
          {/* key: ao trocar de aba a página remonta e a animação de entrada (.page-enter) roda de novo. */}
          <div key={tab} className="page-enter">
            <Page data={data} goTo={goTo} />
          </div>
        </main>
        <CommandPalette open={search} onClose={() => setSearch(false)} items={searchItems} />
        <CifraDock />
        <CifraViva navFor={t => [...SECTIONS, CONFIG].find(x => x.has(t))?.id || null} />

        {/* Barra inferior (celular) */}
        <nav
          className="fixed inset-x-0 bottom-0 z-30 print:hidden grid grid-cols-6 border-t border-line bg-surface/95 backdrop-blur lg:hidden"
          aria-label="Menu"
        >
          {MOBILE.map(x => navButton(x, true))}
        </nav>
      </div>
    </CifraProvider>
  );
}
