import { describe, expect, it } from 'vitest';
import { nightBonus, nightMinutes, payRefOf, setAside, vacationEffects, vacationPayDate, vacationPlan, vacationReminders, workDays } from './ferias';
import { scheduledIncomes } from './account';

const plan = (ferias = {}, extra = {}) => ({
  net: 1470,
  hasVale: true,
  vale: 980,
  valeDay: 15,
  payRule: 'ultimo_dia',
  payRef: 'anterior',
  trabalho: { bruto: 2800, inicio: '18:40', fim: '03:30', escala: '5x2' },
  ferias,
  ...extra
});

describe('trabalho', () => {
  it('conta só os minutos entre 22h e 5h, sem o intervalo', () => {
    expect(nightMinutes('18:40', '03:30', 60)).toBe(270);
    expect(nightMinutes('08:00', '18:40', 60)).toBe(0);
    expect(nightMinutes('22:00', '05:00', 0)).toBe(420);
  });
  it('dias trabalhados pela escala', () => {
    expect(workDays({ escala: '5x2' })).toBeCloseTo(21.74, 1);
    expect(workDays({ escala: '6x1' })).toBeCloseTo(26.09, 1);
    expect(workDays({ escala: 'outra', diasSemana: 4 })).toBeCloseTo(17.39, 1);
  });
  it('adicional noturno estimado e média para as férias', () => {
    const n = nightBonus({
      bruto: 2800,
      inicio: '18:40',
      fim: '03:30',
      escala: '5x2',
      pct: 20,
      divisor: 220,
      intervalo: 60,
      mesesAdicional: 8,
      adicionalHolerite: ''
    });
    // 270 min / 52,5 = 5,14 h × 21,74 dias × (2800/220) × 20%
    expect(n.estimate).toBeCloseTo(284.6, 0);
    expect(n.average).toBeCloseTo((n.estimate * 8) / 12, 1);
    const real = nightBonus({
      bruto: 2800,
      inicio: '18:40',
      fim: '03:30',
      escala: '5x2',
      pct: 20,
      divisor: 220,
      intervalo: 60,
      mesesAdicional: 12,
      adicionalHolerite: 300
    });
    expect(real.monthly).toBe(300);
    expect(real.fromPayslip).toBe(true);
  });
  it('sem resposta, 5º dia útil = mês anterior; o resto = mês atual', () => {
    expect(payRefOf({ payRule: 'quinto_dia_util' })).toBe('anterior');
    expect(payRefOf({ payRule: 'ultimo_dia' })).toBe('atual');
    expect(payRefOf({ payRule: 'ultimo_dia', payRef: 'anterior' })).toBe('anterior');
  });
});

describe('mês de férias', () => {
  it('férias pagas até 2 dias antes, no dia útil anterior se cair no fim de semana', () => {
    expect(vacationPayDate('2027-04-05')).toBe('2027-04-02'); // 03/04 é sábado
    expect(vacationPayDate('2027-03-29')).toBe('2027-03-25'); // 27/03 é sábado e 26/03 é Sexta-feira Santa
  });
  it('férias a partir de 05/04 (pagamento do mês anterior): maio e junho vêm menores', () => {
    const vp = vacationPlan('2027-04', plan({ '2027-04': { start: '2027-04-05', dias: 30 } }));
    expect(vp.perMonth).toEqual({ '2027-04': 26, '2027-05': 4 });
    expect(vp.holes.map(h => [h.payMonth, h.salary])).toEqual([
      ['2027-05', 196],
      ['2027-06', 1274]
    ]);
    // março e abril: salário e vale normais; abril também recebe as férias
    const abr = scheduledIncomes('2027-04', plan({ '2027-04': { start: '2027-04-05', dias: 30 } }));
    expect(abr.map(i => [i.kind, i.date])).toEqual([
      ['ferias', '2027-04-02'],
      ['vale', '2027-04-15'],
      ['salario', '2027-04-30']
    ]);
    expect(abr.find(i => i.kind === 'salario').amount).toBe(1470);
    const mai = scheduledIncomes('2027-05', plan({ '2027-04': { start: '2027-04-05', dias: 30 } }));
    expect(mai.find(i => i.kind === 'salario').amount).toBe(196);
    expect(mai.find(i => i.kind === 'vale').amount).toBe(980);
  });
  it('férias a partir de 29/03: em março entram vale + férias + salário normal', () => {
    const p = plan({ '2027-03': { start: '2027-03-29', dias: 30 } });
    const mar = scheduledIncomes('2027-03', p);
    expect(mar.map(i => i.kind)).toEqual(['vale', 'ferias', 'salario']);
    expect(mar.find(i => i.kind === 'salario').amount).toBe(1470);
    expect(scheduledIncomes('2027-04', p).find(i => i.kind === 'salario').amount).toBe(1323); // 27 dias de março
    expect(scheduledIncomes('2027-05', p).find(i => i.kind === 'salario').amount).toBe(147); // 3 dias de abril
  });
  it('pagamento do mês atual: o buraco cai no próprio mês; mês inteiro zera o salário', () => {
    const p = plan({ '2027-04': { start: '2027-04-01', dias: 30 } }, { payRef: 'atual' });
    const vp = vacationPlan('2027-04', p);
    expect(vp.holes).toHaveLength(1);
    expect(vp.holes[0].payMonth).toBe('2027-04');
    expect(vp.holes[0].salary).toBe(0);
    expect(scheduledIncomes('2027-04', p).some(i => i.kind === 'salario')).toBe(false);
  });
  it('vale que não cai no mês descoberto', () => {
    const p = plan({ '2027-04': { start: '2027-04-01', dias: 30, valeNormal: false } });
    expect(vacationEffects('2027-05', p).valeFactor).toBe(0);
    expect(scheduledIncomes('2027-05', p).some(i => i.kind === 'vale')).toBe(false);
  });
  it('valor digitado só naquele mês manda sobre a estimativa', () => {
    const p = plan({ '2027-04': { start: '2027-04-05' } });
    expect(scheduledIncomes('2027-05', p, { income_30: 500 }).find(i => i.kind === 'salario').amount).toBe(500);
    const real = plan({ '2027-04': { start: '2027-04-05', valorReal: 3000 } });
    expect(scheduledIncomes('2027-04', real).find(i => i.kind === 'ferias').amount).toBe(3000);
  });
  it('valor das férias: 1/3, venda de 10 dias e 13º sem desconto', () => {
    const p = plan({ '2027-04': { start: '2027-04-05', dias: 20, vender: true, adiant13: true } }, { trabalho: { bruto: 3000 } });
    const vp = vacationPlan('2027-04', p);
    expect(vp.amounts.ferias).toBe(2000);
    expect(vp.amounts.terco).toBe(666.67);
    expect(vp.amounts.abono).toBe(1333.33);
    expect(vp.amounts.decimo).toBe(1500);
    // desconto pela proporção líquido ÷ bruto do salário normal (2450 / 3000)
    expect(vp.amounts.desconto).toBeCloseTo(2666.67 * (1 - 2450 / 3000), 1);
  });
  it('não deixa vender 10 dias com 30 de férias', () => {
    const vp = vacationPlan('2027-04', plan({ '2027-04': { dias: 30, vender: true } }));
    expect(vp.vender).toBe(false);
    expect(vp.warnings.length).toBe(1);
  });
  it('quanto separar = contas do mês descoberto − o que ainda entra', () => {
    const p = plan({ '2027-04': { start: '2027-04-01', dias: 30, off: { '2027-05-b': true } } });
    const vp = vacationPlan('2027-04', p);
    const records = [
      {
        month: '2027-05',
        items: [
          { id: 'a', name: 'Aluguel', vale: 0, pagamento: 1500 },
          { id: 'b', name: 'Já pago', vale: 0, pagamento: 300 },
          { id: 'c', name: 'Mercado', vale: 600, pagamento: 0 }
        ]
      }
    ];
    const s = setAside(vp, records);
    expect(s.rows[0].contas).toBe(2100);
    expect(s.rows[0].entra).toBe(980); // vale normal, salário zerado
    expect(s.total).toBe(1120);
  });
  it('lembretes da Cifra', () => {
    const p = plan({ '2027-04': { start: '2027-04-05' } });
    expect(vacationReminders(p, [], '2027-03-20')[0]).toMatchObject({ kind: 'antes', holes: ['2027-05', '2027-06'] });
    expect(vacationReminders(p, [], '2027-04-02')[0].kind).toBe('caiu');
    expect(vacationReminders(p, [], '2026-12-28')).toEqual([]);
  });
});

describe('Cifra de olho no mês de férias', async () => {
  const { watchList } = await import('./cifra');
  it('avisa para separar quando as férias caem', () => {
    const p = plan({ '2027-04': { start: '2027-04-05' } });
    const w = watchList({ ferias: vacationReminders(p, [], '2027-04-02'), today: '2027-04-02', month: '2027-04' });
    expect(w[0].text).toMatch(/^Mês de férias: separe/);
    expect(w[0].goTo).toBe('ferias/2027-04');
  });
});
