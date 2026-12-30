// Configurações > Lembretes: o que vira notificação do Windows e em que horário.
// Fica em db.settings (entra no backup). Quem manda os avisos é components/top/Reminders.jsx.
import { useState } from 'react';
import { BellRing } from 'lucide-react';
import { Field, Notice, PageHeader } from '@/components/ui/Bits';
import useSetting from '@/hooks/useSetting';
import { REMINDERS_KEY, REMINDER_DEFAULTS } from '@/lib/reminders';
import { canNotify, notify } from '@/components/top/Reminders';

const OPTIONS = [
  ['contas', 'Contas no dia do vencimento', 'E um aviso das que ficaram atrasadas.'],
  ['vespera', 'Contas um dia antes', 'Para dar tempo de separar o dinheiro.'],
  ['salario', 'Quando o salário ou o vale cair', 'No dia em que a entrada está prevista.'],
  ['conferencia', 'Conferência com o banco', 'Do dia 1 ao 5 de cada mês, até você conferir.']
];
const HOURS = ['07:00', '08:00', '09:00', '10:00', '12:00', '14:00', '18:00', '20:00'];

function Switch({ on, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-accent' : 'bg-muted/30'}`}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  );
}

export default function Lembretes() {
  const [cfg, save] = useSetting(REMINDERS_KEY, REMINDER_DEFAULTS);
  const [test, setTest] = useState(null);
  if (!cfg) return null;
  const blocked = canNotify() && Notification.permission === 'denied';
  return (
    <div className="space-y-5">
      <PageHeader title="Lembretes" subtitle="Avisos do Windows no canto da tela, sem precisar abrir o app." />
      {!canNotify() && <Notice tone="warn">Este navegador não mostra notificações. No app instalado no Windows elas funcionam.</Notice>}
      {blocked && <Notice tone="warn">As notificações estão bloqueadas para o app. Libere em Configurações do Windows &gt; Sistema &gt; Notificações.</Notice>}
      <section className="card no-lift divide-y divide-line p-0">
        {OPTIONS.map(([key, title, text]) => (
          <div key={key} className="flex items-center gap-4 px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{title}</p>
              <p className="text-sm text-muted">{text}</p>
            </div>
            <Switch on={!!cfg[key]} onChange={v => save({ [key]: v })} label={title} />
          </div>
        ))}
        <div className="flex flex-wrap items-end gap-4 px-5 py-4">
          <Field label="Horário dos avisos" className="w-40">
            <select id="lembretes-hora" className="field" value={cfg.hora} onChange={e => save({ hora: e.target.value })}>
              {HOURS.map(h => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </Field>
          <button
            className="btn-secondary min-h-[44px]"
            onClick={async () =>
              setTest((await notify({ title: 'Lembrete de teste', body: 'É assim que os avisos de contas e salário vão aparecer.' })) ? 'ok' : 'erro')
            }
          >
            <BellRing size={16} /> Testar aviso agora
          </button>
          {test === 'ok' && <span className="text-sm text-good">Aviso enviado. Olhe no canto da tela.</span>}
          {test === 'erro' && <span className="text-sm text-bad">O sistema não deixou mostrar o aviso.</span>}
        </div>
      </section>
      <p className="text-xs text-faint">
        Os avisos aparecem com o app aberto, mesmo minimizado. Com o app fechado ou o PC desligado não tem como avisar: quando você abrir, ele mostra o que
        venceu hoje e o que está atrasado. Cada aviso vem uma vez por dia. Clicar nele abre o app na tela certa.
      </p>
    </div>
  );
}
