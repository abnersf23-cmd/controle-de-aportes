// Dias úteis no Brasil (calendário dos feriados nacionais, o mesmo que o mercado usa para CDI e Selic).
// CDI, Selic, Tesouro e CDB só rendem em dia útil: sábado, domingo e feriado não contam.
// Funções puras, sem acessar banco nem tela.

const pad = n => String(n).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano).
export function easter(year) {
  const a = year % 19,
    b = Math.floor(year / 100),
    c = year % 100,
    d = Math.floor(b / 4),
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31),
    day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

const cache = new Map();
// Feriados nacionais do ano, como 'AAAA-MM-DD'. Inclui Carnaval (segunda e terça), Sexta-feira Santa
// e Corpus Christi, que não têm expediente bancário, e o Dia da Consciência Negra (20/11), feriado
// nacional desde 2024 (Lei 14.759/2023).
export function holidays(year) {
  if (cache.has(year)) return cache.get(year);
  const fixed = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '12-25'];
  if (year >= 2024) fixed.push('11-20');
  const e = easter(year);
  const moving = [-48, -47, -2, 60].map(n => keyOf(addDays(e, n))); // Carnaval seg/ter, Sexta Santa, Corpus Christi
  const set = new Set([...fixed.map(md => `${year}-${md}`), ...moving]);
  cache.set(year, set);
  return set;
}

export const isBusinessDay = d => d.getDay() !== 0 && d.getDay() !== 6 && !holidays(d.getFullYear()).has(keyOf(d));

// O próprio dia, se for útil; senão o próximo dia útil.
export function nextBusinessDay(d) {
  let day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  while (!isBusinessDay(day)) day = addDays(day, 1);
  return day;
}

// Dias úteis no intervalo (a, b]: os dias em que o banco credita rendimento.
export function businessDaysBetween(a, b) {
  let count = 0;
  for (let d = addDays(a, 1); d <= b; d = addDays(d, 1)) if (isBusinessDay(d)) count++;
  return count;
}
