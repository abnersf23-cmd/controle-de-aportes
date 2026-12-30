import { describe, expect, it } from 'vitest';
import { ALLOWED_PERMISSIONS, CSP, permissaoPermitida } from './security.js';

const directive = name => CSP.split('; ').find(d => d.startsWith(name + ' '));

describe('CSP do app desktop', () => {
  it('só deixa rodar scripts do próprio app (sem inline, sem eval, sem outros sites)', () => {
    expect(directive('script-src')).toBe("script-src 'self'");
  });
  it('não deixa a página mandar dados para outros sites', () => {
    expect(directive('connect-src')).toBe("connect-src 'self'");
    expect(directive('form-action')).toBe("form-action 'none'");
  });
  it('bloqueia plugins, <base> e ser aberta dentro de outra página', () => {
    expect(directive('object-src')).toBe("object-src 'none'");
    expect(directive('base-uri')).toBe("base-uri 'none'");
    expect(directive('frame-ancestors')).toBe("frame-ancestors 'none'");
  });
});

describe('permissões', () => {
  it('nega câmera, microfone, localização e leitura da área de transferência', () => {
    for (const p of ['media', 'geolocation', 'clipboard-read', 'display-capture', 'openExternal']) expect(ALLOWED_PERMISSIONS.has(p)).toBe(false);
  });
  it('deixa os lembretes do Windows aparecerem', () => {
    expect(ALLOWED_PERMISSIONS.has('notifications')).toBe(true);
  });
  it('mantém a pasta do backup automático funcionando', () => {
    expect(ALLOWED_PERMISSIONS.has('fileSystem')).toBe(true);
  });
});

describe('microfone (pedir com voz)', () => {
  it('libera só o áudio e só para o próprio app', () => {
    expect(permissaoPermitida('media', { mediaTypes: ['audio'] }, true)).toBe(true);
    expect(permissaoPermitida('media', { mediaTypes: ['audio'] }, false)).toBe(false);
  });
  it('nega câmera, áudio + câmera e pedido sem tipo', () => {
    expect(permissaoPermitida('media', { mediaTypes: ['video'] }, true)).toBe(false);
    expect(permissaoPermitida('media', { mediaTypes: ['audio', 'video'] }, true)).toBe(false);
    expect(permissaoPermitida('media', {}, true)).toBe(false);
  });
  it('continua negando localização, tela e leitura da área de transferência', () => {
    for (const p of ['geolocation', 'clipboard-read', 'display-capture', 'openExternal'])
      expect(permissaoPermitida(p, { mediaTypes: ['audio'] }, true)).toBe(false);
    expect(permissaoPermitida('notifications', {}, true)).toBe(true);
  });
});
