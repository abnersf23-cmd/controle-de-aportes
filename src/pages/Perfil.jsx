// Configurações > Perfil: como a Cifra te chama e o dia do seu aniversário (para a festa da semana).
// Fica só neste computador, junto com os outros dados, e entra no backup. Não tem login.
import { useEffect, useState } from 'react';
import Cifra from '@/components/cifra/Cifra';
import { PERFIL_KEY } from '@/components/cifra/CifraContext';
import { Field, PageHeader } from '@/components/ui/Bits';
import { useAction } from '@/components/ui/Toast';
import useSetting from '@/hooks/useSetting';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const pad = n => String(n).padStart(2, '0');

export default function Perfil() {
  const run = useAction();
  const [perfil, save] = useSetting(PERFIL_KEY, { nome: '', aniversario: '' });
  const [nome, setNome] = useState('');
  const [dia, setDia] = useState('');
  const [mes, setMes] = useState('');
  useEffect(() => {
    if (!perfil) return;
    setNome(perfil.nome || '');
    const [m, d] = String(perfil.aniversario || '').split('-');
    setMes(m ? String(Number(m)) : '');
    setDia(d ? String(Number(d)) : '');
  }, [perfil?.nome, perfil?.aniversario]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!perfil) return null;
  const maxDia = mes ? new Date(2024, Number(mes), 0).getDate() : 31;

  const onSave = e => {
    e.preventDefault();
    const aniversario = dia && mes ? `${pad(mes)}-${pad(Math.min(Number(dia), maxDia))}` : '';
    run(() => save({ nome: nome.trim().slice(0, 40), aniversario }), 'Perfil salvo.');
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Perfil" subtitle="Como a Cifra te chama e quando é o seu aniversário. Fica só neste computador e vai junto no backup." />
      <form onSubmit={onSave} className="card rise grid gap-4 rounded-[20px] px-[22px] py-5 sm:grid-cols-[auto_minmax(0,1fr)]">
        <Cifra size={88} mood="feliz" look={{ outfit: dia && mes ? 'niver' : null }} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Como a Cifra te chama" className="sm:col-span-2">
            <input id="perfil-nome" className="field" value={nome} maxLength={40} onChange={e => setNome(e.target.value)} placeholder="Seu nome ou apelido" />
          </Field>
          <Field label="Dia do aniversário">
            <select id="perfil-dia" className="field" value={dia} onChange={e => setDia(e.target.value)}>
              <option value="">—</option>
              {Array.from({ length: maxDia }, (_, i) => (
                <option key={i + 1} value={String(i + 1)}>
                  {i + 1}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Mês do aniversário" hint="Na semana do aniversário o app inteiro entra em festa (dá para desligar em Aparência).">
            <select id="perfil-mes" className="field" value={mes} onChange={e => setMes(e.target.value)}>
              <option value="">—</option>
              {MESES.map((m, i) => (
                <option key={m} value={String(i + 1)}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <button className="btn-primary">Salvar</button>
          </div>
        </div>
      </form>
    </div>
  );
}
