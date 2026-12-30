// Motor de reconhecimento de fala: Vosk (libvosk.dll via koffi), pt-BR, 16 kHz, offline.
// Interface que o resto do app usa (trocar de motor = escrever outro arquivo com a mesma forma):
//   const m = await abrirMotor({ pastaLib, pastaModelo })
//   const e = m.novaEscuta({ palavras })   // palavras: lista fechada (ex.: sim/não) ou nada = livre
//   e.aceitar(bufferInt16)                 // pedaços de áudio, enquanto a pessoa fala
//   await e.fim() -> texto                 // texto final; libera a escuta
//   e.cancelar()                           // descarta sem resultado
// O áudio só passa pela memória: nada é gravado em disco.
import path from 'node:path';

export const NOME_MOTOR = 'vosk-small-pt-0.3';
const TAXA = 16000;

export async function abrirMotor({ pastaLib, pastaModelo }) {
  // As DLLs de apoio (libstdc++, libgcc, winpthread) estão na mesma pasta da libvosk.
  if (!process.env.PATH.toLowerCase().includes(pastaLib.toLowerCase())) process.env.PATH = `${pastaLib}${path.delimiter}${process.env.PATH}`;
  const koffi = (await import('koffi')).default;
  const lib = koffi.load(path.join(pastaLib, 'libvosk.dll'));
  const f = {
    log: lib.func('void vosk_set_log_level(int)'),
    modelo: lib.func('void* vosk_model_new(const char*)'),
    novo: lib.func('void* vosk_recognizer_new(void*, float)'),
    novoGrm: lib.func('void* vosk_recognizer_new_grm(void*, float, const char*)'),
    aceitar: lib.func('int vosk_recognizer_accept_waveform(void*, const char*, int)'),
    final: lib.func('const char* vosk_recognizer_final_result(void*)'),
    liberar: lib.func('void vosk_recognizer_free(void*)')
  };
  f.log(-1);
  // Carregar o modelo leva ~0,5 s: roda fora da linha principal para não travar a janela.
  const modelo = await new Promise((ok, falha) =>
    f.modelo.async(pastaModelo, (erro, m) => (erro ? falha(erro) : m ? ok(m) : falha(new Error('o Vosk não abriu o modelo'))))
  );
  return {
    nome: NOME_MOTOR,
    novaEscuta({ palavras } = {}) {
      const rec = palavras?.length ? f.novoGrm(modelo, TAXA, JSON.stringify([...palavras, '[unk]'])) : f.novo(modelo, TAXA);
      if (!rec) throw new Error('o Vosk não abriu a escuta');
      let aberta = true;
      return {
        aceitar(buf) {
          if (aberta && buf?.length) f.aceitar(rec, buf, buf.length - (buf.length % 2));
        },
        fim() {
          if (!aberta) return Promise.resolve('');
          aberta = false;
          return new Promise((ok, falha) =>
            f.final.async(rec, (erro, json) => {
              f.liberar(rec);
              if (erro) return falha(erro);
              try {
                ok(String(JSON.parse(json || '{}').text || '').trim());
              } catch (e) {
                falha(e);
              }
            })
          );
        },
        cancelar() {
          if (!aberta) return;
          aberta = false;
          f.liberar(rec);
        }
      };
    }
  };
}
