import { describe, expect, it } from 'vitest';
import { importKey, importSummary, parseCsv, parseDate, parseMoney, parseOfx, parseStatementFile, reviewImport } from './extrato';

describe('Leitura de valores e datas', () => {
  it('valores no formato brasileiro e americano', () => {
    expect(parseMoney('1.234,56')).toBe(1234.56);
    expect(parseMoney('-12.50')).toBe(-12.5);
    expect(parseMoney('R$ -30,00')).toBe(-30);
    expect(parseMoney('(30,00)')).toBe(-30);
    expect(parseMoney('1,234.56')).toBe(1234.56);
    expect(parseMoney('2.000')).toBe(2000);
    expect(parseMoney('abc')).toBeNull();
  });
  it('datas', () => {
    expect(parseDate('31/12/2026')).toBe('2026-12-31');
    expect(parseDate('2026-12-31')).toBe('2026-12-31');
    expect(parseDate('20261231120000[-3:BRT]')).toBe('2026-12-31');
    expect(parseDate('31/02/2026')).toBeNull();
  });
});

describe('CSV', () => {
  it('estilo Nubank (vírgula, valor com sinal)', () => {
    const csv = 'Data,Valor,Identificador,Descrição\n01/12/2026,-45.00,abc,Compra no débito - NUCELL\n02/12/2026,650.00,def,Transferência recebida';
    expect(parseCsv(csv)).toEqual([
      { date: '2026-12-01', amount: -45, note: 'Compra no débito - NUCELL', fitid: null },
      { date: '2026-12-02', amount: 650, note: 'Transferência recebida', fitid: null }
    ]);
  });
  it('ponto e vírgula, cabeçalho depois de linhas de informação e crédito/débito separados', () => {
    const csv =
      'Extrato conta;;\nPeríodo: dezembro;;\nData Lançamento;Histórico;Crédito;Débito\n"05/12/2026";"PIX ENVIADO";;"1.200,00"\n06/12/2026;Salário;3.000,00;';
    expect(parseCsv(csv)).toEqual([
      { date: '2026-12-05', amount: -1200, note: 'PIX ENVIADO', fitid: null },
      { date: '2026-12-06', amount: 3000, note: 'Salário', fitid: null }
    ]);
  });
  it('erro claro quando não acha as colunas', () => {
    expect(() => parseCsv('a;b\n1;2')).toThrow(/colunas de data e valor/);
  });
});

describe('OFX', () => {
  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203000000[-3:BRT]<TRNAMT>-20.50<FITID>X1<MEMO>UBER *TRIP
</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261204<TRNAMT>100.00<FITID>X2<NAME>Pix recebido
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  it('lê os lançamentos', () => {
    expect(parseOfx(ofx)).toEqual([
      { date: '2026-12-03', amount: -20.5, note: 'UBER *TRIP', fitid: 'X1' },
      { date: '2026-12-04', amount: 100, note: 'Pix recebido', fitid: 'X2' }
    ]);
    expect(parseStatementFile('extrato.ofx', ofx)).toHaveLength(2);
  });
});

describe('Conferência antes de importar', () => {
  const rows = [
    { date: '2026-12-03', amount: -20.5, note: 'UBER', fitid: 'X1' },
    { date: '2026-12-10', amount: -400, note: 'Faculdade', fitid: 'X2' },
    { date: '2026-12-12', amount: 50, note: 'Pix', fitid: 'X3' }
  ];
  const statement = [
    { id: 'a', date: '2026-12-03', amount: -20.5, row: { origin: { key: importKey(rows[0]) } }, label: 'UBER' },
    { id: 'b', date: '2026-12-11', amount: -400, row: { origin: { key: 'conta-x' } }, label: 'Conta paga' }
  ];
  it('marca já importado, parecido (desmarcado) e novo', () => {
    const r = reviewImport(rows, statement);
    expect(r.map(x => [x.status, x.pick])).toEqual([
      ['importado', false],
      ['parecido', false],
      ['novo', true]
    ]);
    expect(importSummary(r)).toEqual({ count: 1, inn: 50, out: 0, net: 50 });
  });
});
