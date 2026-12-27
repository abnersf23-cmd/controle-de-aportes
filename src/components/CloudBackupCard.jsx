// Configurações > Backup: backup automático COM SENHA numa pasta do Google Drive para computador.
// A lógica está em services/cloudBackup.js.
import { useEffect, useState } from 'react';
import { Cloud, KeyRound, ShieldCheck } from 'lucide-react';
import { Notice } from '@/components/ui/Bits';
import { useAction, useToast } from '@/components/ui/Toast';
import { MIN_PASSWORD } from '@/lib/crypto';
import { autoBackupSupported } from '@/services/autoBackup';
import {
  chooseCloudFolder,
  cloudFolderStatus,
  disableCloud,
  getCloudFolder,
  lastCloudBackup,
  passwordStatus,
  reactivateCloud,
  savePassword,
  writeCloudBackup
} from '@/services/cloudBackup';

export default function CloudBackupCard() {
  const run = useAction();
  const toast = useToast();
  const [state, setState] = useState(null);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(false);
  const refresh = () => setTick(t => t + 1);
  useEffect(() => {
    let alive = true;
    (async () => {
      const [status, dir, last, pass] = await Promise.all([cloudFolderStatus(), getCloudFolder(), lastCloudBackup(), passwordStatus()]);
      if (alive) setState({ status, folder: dir?.path || dir?.name || null, last, pass });
    })();
    return () => {
      alive = false;
    };
  }, [tick]);
  if (!autoBackupSupported() || !state) return null;
  const { status, folder, last, pass } = state;

  // Escolher/trocar a pasta: se cancelar a janela não avisa nada; se a gravação falhar, a pasta não fica salva.
  const pickFolder = done =>
    run(async () => {
      const name = await chooseCloudFolder();
      if (!name) return;
      refresh();
      toast(done);
    });

  const onPassword = async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const p = String(f.get('password') || '');
    if (
      await run(async () => {
        if (p.length < MIN_PASSWORD) throw new Error(`A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
        if (p !== f.get('confirm')) throw new Error('As senhas não são iguais.');
        await savePassword(p);
        const dir = await getCloudFolder();
        if (dir && (await cloudFolderStatus()) === 'granted') await writeCloudBackup(dir);
      }, 'Senha guardada. O próximo backup na nuvem já sai com ela.')
    ) {
      setEditing(false);
      refresh();
    }
  };

  return (
    <section className="card space-y-3 p-5" aria-label="Backup na nuvem com senha">
      <h2 className="flex items-center gap-2 font-bold">
        <Cloud size={18} className="text-info" /> Backup automático no Google Drive (com senha)
      </h2>
      <p className="text-sm text-muted">
        Instale o <strong>Google Drive para computador</strong> (grátis) e crie uma pasta dentro dele, por exemplo <code>G:\Meu Drive\Backup Aportes</code>. O
        app grava ali, a cada mudança, <code>backup-controle-aportes-AAAA-MM-DD-protegido.json</code> criptografado (AES-256) e o Drive sobe sozinho para a
        nuvem. Guarda os 30 mais novos. O app não faz login no Google e nunca grava nessa pasta sem senha.
      </p>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="flex items-center gap-1.5 font-semibold">
          <KeyRound size={15} /> Senha:
        </span>
        {pass.has ? (
          <span className="text-good">guardada{pass.desktop ? ' (cifrada pelo Windows)' : ' (só até fechar o app)'}</span>
        ) : (
          <span className="text-bad">não definida</span>
        )}
        <button className="btn-ghost py-1 text-[13px]" onClick={() => setEditing(v => !v)}>
          {pass.has ? 'Trocar senha' : 'Definir senha'}
        </button>
      </div>
      {(editing || !pass.has) && (
        <form onSubmit={onPassword} className="space-y-2 rounded-xl bg-surface2 p-3">
          <div className="flex flex-wrap gap-2">
            <input
              name="password"
              type="password"
              minLength={MIN_PASSWORD}
              required
              autoComplete="new-password"
              placeholder={`Senha (mín. ${MIN_PASSWORD})`}
              aria-label="Senha para o Google Drive"
              className="field mt-0 min-h-[40px] flex-1 rounded-xl"
            />
            <input
              name="confirm"
              type="password"
              required
              autoComplete="new-password"
              placeholder="Repita a senha"
              aria-label="Confirmar a senha do Drive"
              className="field mt-0 min-h-[40px] flex-1 rounded-xl"
            />
            <button className="btn-primary min-h-[40px]">Guardar senha</button>
          </div>
          <p className="text-xs text-faint">
            Anote a senha em um lugar seguro: sem ela, o backup do Drive não abre (nem por mim). Para restaurar, use "Importar backup" aqui embaixo e digite a
            senha.
          </p>
        </form>
      )}

      {status === 'off' && (
        <button disabled={!pass.has} className="btn-primary" onClick={() => pickFolder('Backup na nuvem ativado. Primeiro arquivo protegido gravado.')}>
          Escolher a pasta do Google Drive…
        </button>
      )}
      {status === 'granted' && (
        <Notice tone="good" icon={ShieldCheck}>
          Ativo na pasta <strong>{folder}</strong>.{last && <> Último backup protegido: {new Date(last).toLocaleString('pt-BR')}.</>}
        </Notice>
      )}
      {status === 'prompt' && (
        <Notice tone="info" icon={Cloud}>
          Pausado: o app precisa da sua confirmação para voltar a gravar na pasta <strong>{folder}</strong>. Clique em "Reativar".
        </Notice>
      )}
      {status === 'denied' && <Notice tone="bad">Sem acesso à pasta {folder}. Escolha a pasta de novo.</Notice>}
      {status !== 'off' && (
        <div className="flex flex-wrap gap-2">
          {status === 'prompt' && (
            <button
              className="btn-primary"
              onClick={() =>
                run(async () => {
                  if (!(await reactivateCloud())) throw new Error('Permissão não concedida.');
                  refresh();
                }, 'Backup na nuvem reativado.')
              }
            >
              Reativar
            </button>
          )}
          {status === 'granted' && (
            <button
              className="btn-secondary"
              onClick={() =>
                run(async () => {
                  await writeCloudBackup(await getCloudFolder());
                  refresh();
                }, 'Backup protegido gravado agora.')
              }
            >
              Fazer backup agora
            </button>
          )}
          <button className="btn-secondary" onClick={() => pickFolder('Pasta trocada. Backup protegido gravado nela.')}>
            Trocar pasta
          </button>
          <button
            className="btn-ghost"
            onClick={() =>
              run(async () => {
                await disableCloud();
                refresh();
              }, 'Backup na nuvem desativado. Os arquivos que já estão no Drive continuam lá.')
            }
          >
            Desativar
          </button>
        </div>
      )}
    </section>
  );
}
