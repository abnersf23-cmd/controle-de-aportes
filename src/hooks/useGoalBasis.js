// Escolhas que valem para TODAS as metas do app: patrimônio bruto ou líquido de IR, o retorno
// esperado de FIIs e Ações e a inflação (as duas últimas vêm da Projeção). Ver lib/goals.js.
import useSetting from '@/hooks/useSetting';
import useMarketRates from '@/hooks/useMarketRates';
import { GOAL_BASIS_DEFAULTS, GOAL_BASIS_KEY, goalBasisOf } from '@/lib/goals';

export const PROJECTION_KEY = 'projection';
export const PROJECTION_DEFAULTS = { inflation: null, stockReturn: 0, fromCurrent: true };

export default function useGoalBasis() {
  const [g, saveG] = useSetting(GOAL_BASIS_KEY, GOAL_BASIS_DEFAULTS);
  const [proj, saveProj] = useSetting(PROJECTION_KEY, PROJECTION_DEFAULTS);
  const market = useMarketRates();
  const o = proj || PROJECTION_DEFAULTS;
  const ipca = market.rates?.ipca;
  return {
    loading: g === undefined || proj === undefined,
    basis: goalBasisOf(g),
    setBasis: basis => saveG({ basis }),
    stockReturn: Number(o.stockReturn) || 0,
    // A que você digitou na Projeção, senão o IPCA dos últimos 12 meses do Banco Central.
    inflation: o.inflation ?? ipca?.value ?? 0,
    ipca,
    market,
    projection: o,
    saveProjection: saveProj
  };
}
