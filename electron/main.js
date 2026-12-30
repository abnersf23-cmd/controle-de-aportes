// Processo principal do app desktop (Electron).
//
// Como o app desktop funciona, em 3 ideias:
// 1. A janela é um Chromium que abre o mesmo app React do modo web (a pasta dist/,
//    gerada pelo "vite build"). Nada da interface muda.
// 2. Em vez de abrir os arquivos como file://, o app usa um endereço próprio,
//    app://controle-aportes/. Isso dá ao app uma "origem" fixa: o IndexedDB (onde ficam
//    seus dados) fica sempre no mesmo lugar e o app roda como site seguro (https-like).
// 3. A IA do Cifra (electron/cifraAI.js) também roda aqui, com a chave guardada só neste processo.
//    A voz do Cifra (electron/cifraVoz.js) também: gerada aqui, sem internet e sem a voz do Windows.
//    A atualização automática (electron/updater.js) também: baixa do GitHub e só instala depois
//    de gravar um backup.
// 4. Quando o app pede /api/bcb/..., /api/yahoo/... ou /api/dolar, quem busca na internet
//    é ESTE processo (Node.js, sem bloqueio de CORS), usando a mesma lista de rotas do
//    proxy do Vite (electron/proxyRoutes.js). A página nunca ganha acesso ao Node.
//
// Segurança: contextIsolation + sandbox ligados, nodeIntegration desligado, sem preload
// (a página não recebe nenhuma função extra), links externos abrem no navegador padrão,
// só três destinos de internet são aceitos, a página tem uma CSP (electron/security.js)
// e só recebe as permissões da lista. O executável também vem "travado" pelos fuses
// (package.json > build > electronFuses).
import { app, BrowserWindow, dialog, Menu, net, protocol, safeStorage, session, shell } from 'electron';
import { readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ask, friendlyError, isValidKey } from './cifraAI.js';
import { iniciarOuvir, ouvirRoute } from './cifraOuvir.js';
import { fecharVoz, iniciarVoz, vozRoute } from './cifraVoz.js';
import { MAX_BYTES, testFolder, writeBackupFile } from './cloudFolder.js';
import { resolveProxyUrl } from './proxyRoutes.js';
import { checkOnFocus, initUpdater, updateRoute } from './updater.js';
import { CSP, permissaoPermitida } from './security.js';
import { DEFAULT_ZOOM, clampZoom, parseZoomFile, stepZoom } from './zoom.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', 'dist');
const SCHEME = 'app';
const HOST = 'controle-aportes';
const ORIGIN = `${SCHEME}://${HOST}`;
const PROXY_TIMEOUT_MS = 15000;
// Resposta da internet maior que isso é recusada (uma cotação tem poucos KB).
const PROXY_MAX_BYTES = 5 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8'
};

// Precisa ser chamado antes do app ficar pronto. "standard" + "secure" fazem o
// app:// se comportar como um site https (IndexedDB, fetch, File System Access).
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

const text = (status, body) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

// Repassa /api/... para a internet (o mesmo papel do proxy do Vite no modo web).
async function proxy(request, url) {
  if (request.method !== 'GET') return text(405, 'Método não permitido');
  const target = resolveProxyUrl(url.pathname + url.search);
  if (!target) return text(404, 'Rota desconhecida');
  try {
    const res = await net.fetch(target.url, {
      headers: { Accept: 'application/json', ...target.headers },
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS)
    });
    const body = await res.arrayBuffer();
    if (body.byteLength > PROXY_MAX_BYTES) return text(502, 'Resposta grande demais');
    return new Response(body, { status: res.status, headers: { 'Content-Type': res.headers.get('content-type') || 'application/json' } });
  } catch (e) {
    // Sem internet ou site fora do ar: o app trata o erro e mantém o último valor salvo.
    return text(502, `Falha ao buscar: ${e?.message || e}`);
  }
}

// Entrega um arquivo de dist/. Caminho desconhecido cai no index.html.
async function serveFile(pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return text(400, 'Caminho inválido');
  }
  const file = path.normalize(path.join(DIST, rel));
  // Impede "../" de sair da pasta dist/.
  if (file !== DIST && !file.startsWith(DIST + path.sep)) return text(403, 'Proibido');
  const isFile = await stat(file).then(
    s => s.isFile(),
    () => false
  );
  const target = isFile ? file : path.join(DIST, 'index.html');
  try {
    const body = await readFile(target);
    const type = MIME[path.extname(target).toLowerCase()] || 'application/octet-stream';
    const headers = { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' };
    if (type.startsWith('text/html')) headers['Content-Security-Policy'] = CSP;
    return new Response(body, { status: 200, headers });
  } catch {
    return text(404, 'Arquivo não encontrado. Rode "npm run build" antes de abrir o app desktop.');
  }
}

// ---------- Tamanho da tela (zoom) ----------
// Fica em zoom.json, na pasta de dados do app. Ver electron/zoom.js.
const zoomFile = () => path.join(app.getPath('userData'), 'zoom.json');
let zoom = DEFAULT_ZOOM;
async function loadZoom() {
  zoom = parseZoomFile(await readFile(zoomFile(), 'utf8').catch(() => ''));
}
function setZoom(value) {
  zoom = clampZoom(value);
  mainWindow?.webContents.setZoomFactor(zoom);
  writeFile(zoomFile(), JSON.stringify({ zoom })).catch(() => {});
  return zoom;
}
// A tela Aparência lê e muda o zoom por aqui: GET /__zoom (ler) e /__zoom?set=0.9 (mudar).
function zoomRoute(url) {
  const value = url.searchParams.get('set');
  const current = value == null ? zoom : setZoom(value);
  return new Response(JSON.stringify({ zoom: current, default: DEFAULT_ZOOM }), { headers: { 'Content-Type': 'application/json' } });
}

// ---------- IA do Cifra ----------
// A chave fica em cifra-chave.bin (pasta de dados do app), cifrada pelo Windows (safeStorage):
// só este usuário, neste computador, consegue abrir. A página nunca recebe a chave de volta.
// Em desenvolvimento (fora do instalador) também vale ANTHROPIC_API_KEY do ambiente ou do .env.
const keyFile = () => path.join(app.getPath('userData'), 'cifra-chave.bin');
async function devKey() {
  if (app.isPackaged) return null;
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY.trim();
  const env = await readFile(path.join(__dirname, '..', '.env'), 'utf8').catch(() => '');
  const m = /^\s*ANTHROPIC_API_KEY\s*=\s*"?([^"\r\n]+)"?/m.exec(env);
  return m ? m[1].trim() : null;
}
async function savedKey() {
  const buf = await readFile(keyFile()).catch(() => null);
  if (!buf || !safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(buf);
  } catch {
    return null;
  }
}
async function apiKey() {
  const saved = await savedKey();
  if (saved) return { key: saved, source: 'salva' };
  const dev = await devKey();
  return dev ? { key: dev, source: 'env' } : { key: null, source: null };
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
async function readJson(request) {
  const body = await request.text();
  if (body.length > 100 * 1024) throw new Error('Pedido grande demais');
  return JSON.parse(body || '{}');
}
// GET /__cifra/status · POST /__cifra/chave {key} (key vazia apaga) · POST /__cifra/perguntar
async function cifraRoute(request, url) {
  // Só a página do app chama (cabeçalho próprio, que um link ou formulário não consegue mandar).
  if (request.headers.get('x-cifra') !== '1') return json(403, { error: 'Proibido' });
  const route = url.pathname.slice('/__cifra/'.length);
  try {
    if (route === 'status' && request.method === 'GET') {
      const { key, source } = await apiKey();
      return json(200, { hasKey: Boolean(key), source, canSave: safeStorage.isEncryptionAvailable() });
    }
    if (route === 'chave' && request.method === 'POST') {
      const { key } = await readJson(request);
      if (!key) {
        await rm(keyFile(), { force: true });
        return json(200, { ok: true });
      }
      if (!isValidKey(key)) return json(400, { error: 'Essa chave não parece uma chave da Anthropic (começa com sk-ant-).' });
      if (!safeStorage.isEncryptionAvailable()) return json(500, { error: 'Este computador não permite guardar a chave cifrada.' });
      await writeFile(keyFile(), safeStorage.encryptString(String(key).trim()));
      return json(200, { ok: true });
    }
    if (route === 'perguntar' && request.method === 'POST') {
      const { key } = await apiKey();
      if (!key) return json(400, { error: 'Falta a chave da API em Configurações > Cifra.' });
      const body = await readJson(request);
      try {
        return json(200, await ask({ apiKey: key, body }));
      } catch (e) {
        if (e?.status == null && /Pergunta|Resumo/.test(e?.message || '')) return json(400, { error: e.message });
        return json(502, { error: friendlyError(e) });
      }
    }
    return json(404, { error: 'Rota desconhecida' });
  } catch (e) {
    return json(400, { error: String(e?.message || e) });
  }
}

// ---------- Senha do backup na nuvem ----------
// A senha do backup automático da pasta do Google Drive fica em backup-senha.bin, cifrada pelo
// Windows (safeStorage), igual à chave do Cifra. O arquivo que vai para o Drive sai sempre
// criptografado (AES-256) com ela; sem a senha o arquivo não abre.
// GET /__backup/senha → { has, canSave } · GET /__backup/senha?ler=1 → { password }
// POST /__backup/senha { password } (vazia apaga)
const backupPassFile = () => path.join(app.getPath('userData'), 'backup-senha.bin');
async function savedBackupPassword() {
  const buf = await readFile(backupPassFile()).catch(() => null);
  if (!buf || !safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(buf);
  } catch {
    return null;
  }
}
// ---------- Pasta do backup na nuvem (gravada pelo Node, ver electron/cloudFolder.js) ----------
// GET /__backup/pasta → { path, name } · POST /__backup/pasta → abre a janela do Windows, testa e guarda
// DELETE /__backup/pasta → esquece a pasta · POST /__backup/arquivo { name, content } → grava (só criptografado)
const backupDirFile = () => path.join(app.getPath('userData'), 'backup-pasta.json');
async function savedBackupDir() {
  try {
    const { path: dir } = JSON.parse(await readFile(backupDirFile(), 'utf8'));
    return typeof dir === 'string' && dir ? dir : null;
  } catch {
    return null;
  }
}
const dirInfo = dir => ({ path: dir, name: dir ? path.basename(dir) || dir : null });
async function folderRoute(request, url) {
  if (url.pathname === '/__backup/pasta') {
    if (request.method === 'GET') return json(200, dirInfo(await savedBackupDir()));
    if (request.method === 'DELETE') {
      await rm(backupDirFile(), { force: true });
      return json(200, { ok: true });
    }
    if (request.method === 'POST') {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: 'Escolha a pasta do Google Drive para o backup',
        properties: ['openDirectory', 'createDirectory'],
        defaultPath: (await savedBackupDir()) || undefined
      });
      if (res.canceled || !res.filePaths?.[0]) return json(200, { canceled: true });
      const dir = res.filePaths[0];
      await testFolder(dir); // só guarda a pasta se der para gravar nela de verdade
      await writeFile(backupDirFile(), JSON.stringify({ path: dir }));
      return json(200, dirInfo(dir));
    }
  }
  if (url.pathname === '/__backup/arquivo' && request.method === 'POST') {
    const dir = await savedBackupDir();
    if (!dir) return json(400, { error: 'Escolha a pasta do Google Drive antes.' });
    const raw = await request.text();
    if (raw.length > MAX_BYTES + 1024) return json(400, { error: 'Backup grande demais.' });
    const { name, content } = JSON.parse(raw || '{}');
    await writeBackupFile(dir, name, content);
    return json(200, { ok: true, at: new Date().toISOString() });
  }
  return json(404, { error: 'Rota desconhecida' });
}

async function backupRoute(request, url) {
  if (request.headers.get('x-cifra') !== '1') return json(403, { error: 'Proibido' });
  if (url.pathname === '/__backup/pasta' || url.pathname === '/__backup/arquivo') {
    try {
      return await folderRoute(request, url);
    } catch (e) {
      return json(400, { error: String(e?.message || e) });
    }
  }
  if (url.pathname !== '/__backup/senha') return json(404, { error: 'Rota desconhecida' });
  try {
    if (request.method === 'GET') {
      const pass = await savedBackupPassword();
      if (url.searchParams.get('ler') === '1') return json(200, { password: pass || null });
      return json(200, { has: Boolean(pass), canSave: safeStorage.isEncryptionAvailable() });
    }
    if (request.method === 'POST') {
      const { password } = await readJson(request);
      if (!password) {
        await rm(backupPassFile(), { force: true });
        return json(200, { ok: true });
      }
      if (String(password).length < 8 || String(password).length > 200) return json(400, { error: 'A senha precisa ter de 8 a 200 caracteres.' });
      if (!safeStorage.isEncryptionAvailable()) return json(500, { error: 'Este computador não permite guardar a senha cifrada.' });
      await writeFile(backupPassFile(), safeStorage.encryptString(String(password)));
      return json(200, { ok: true });
    }
    return json(405, { error: 'Método não permitido' });
  } catch (e) {
    return json(400, { error: String(e?.message || e) });
  }
}

function handleAppProtocol(request) {
  const url = new URL(request.url);
  if (url.host !== HOST) return text(404, 'Não encontrado');
  if (url.pathname === '/__zoom') return zoomRoute(url);
  if (url.pathname.startsWith('/__cifra/')) return cifraRoute(request, url);
  if (url.pathname.startsWith('/__backup/')) return backupRoute(request, url);
  if (url.pathname.startsWith('/__update/')) return updateRoute(request, url);
  if (url.pathname.startsWith('/__voz/')) return vozRoute(request, url);
  if (url.pathname.startsWith('/__ouvir/')) return ouvirRoute(request, url);
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return proxy(request, url);
  return serveFile(url.pathname);
}

const isOwnUrl = url => {
  if (url === ORIGIN || url.startsWith(ORIGIN + '/')) return true;
  // Em desenvolvimento (ELECTRON_DEV_URL), o servidor do Vite também conta como "o app".
  const devUrl = !app.isPackaged && process.env.ELECTRON_DEV_URL;
  return Boolean(devUrl) && url.startsWith(new URL(devUrl).origin);
};

function openExternal(url) {
  // Só links https vão para o navegador padrão; o resto é ignorado.
  if (/^https:\/\//i.test(url)) shell.openExternal(url);
}

function buildMenu() {
  const template = [
    { label: 'Arquivo', submenu: [{ role: 'quit', label: 'Sair' }] },
    {
      label: 'Exibir',
      submenu: [
        { role: 'reload', label: 'Recarregar' },
        { type: 'separator' },
        // Mesmo efeito dos atalhos de sempre, mas o app lembra o tamanho ao reabrir.
        { label: `Tamanho padrão (${Math.round(DEFAULT_ZOOM * 100)}%)`, accelerator: 'CommandOrControl+0', click: () => setZoom(DEFAULT_ZOOM) },
        { label: 'Aumentar', accelerator: 'CommandOrControl+=', click: () => setZoom(stepZoom(zoom, 1)) },
        { label: 'Aumentar', accelerator: 'CommandOrControl+Plus', visible: false, acceleratorWorksWhenHidden: true, click: () => setZoom(stepZoom(zoom, 1)) },
        { label: 'Diminuir', accelerator: 'CommandOrControl+-', click: () => setZoom(stepZoom(zoom, -1)) },
        {
          label: 'Aumentar',
          accelerator: 'CommandOrControl+numadd',
          visible: false,
          acceleratorWorksWhenHidden: true,
          click: () => setZoom(stepZoom(zoom, 1))
        },
        {
          label: 'Diminuir',
          accelerator: 'CommandOrControl+numsub',
          visible: false,
          acceleratorWorksWhenHidden: true,
          click: () => setZoom(stepZoom(zoom, -1))
        },
        { label: 'Tamanho padrão', accelerator: 'CommandOrControl+num0', visible: false, acceleratorWorksWhenHidden: true, click: () => setZoom(DEFAULT_ZOOM) },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Tela cheia' },
        // Ferramentas do desenvolvedor só aparecem fora do instalador.
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools', label: 'Ferramentas do desenvolvedor' }])
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'Controle de Aportes',
    backgroundColor: '#090c14', // mesma cor do tema escuro: evita o "flash" branco ao abrir
    autoHideMenuBar: true, // a barra de menu aparece ao apertar Alt
    // No Windows o ícone vem do próprio .exe; este é só para rodar em desenvolvimento.
    ...(app.isPackaged ? {} : { icon: path.join(__dirname, '..', 'build', 'icon.png') }),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  // Testes automáticos do app empacotado (CONTROLE_APORTES_OCULTO=1, sempre com --user-data-dir
  // temporário): a janela abre fora da tela, sem roubar o foco e sem aparecer na barra de tarefas.
  if (process.env.CONTROLE_APORTES_OCULTO === '1') {
    mainWindow.setSkipTaskbar(true);
    mainWindow.setPosition(-20000, -20000);
    mainWindow.once('ready-to-show', () => mainWindow.showInactive());
  } else mainWindow.once('ready-to-show', () => mainWindow.show());
  // Zoom salvo: aplicado a cada carregamento, antes de a janela aparecer (o Chromium volta a 100% ao recarregar).
  mainWindow.webContents.on('dom-ready', () => mainWindow?.webContents.setZoomFactor(zoom));
  // Ctrl + rodinha do mouse.
  mainWindow.webContents.on('zoom-changed', (_event, direction) => setZoom(stepZoom(zoom, direction === 'in' ? 1 : -1)));

  // Links com target="_blank" ou window.open: abre no navegador, nunca numa janela nova do app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  // A janela nunca sai do app:// (um link clicado por engano abre no navegador).
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isOwnUrl(url)) return;
    event.preventDefault();
    openExternal(url);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // ELECTRON_DEV_URL permite abrir o servidor do Vite (npm run dev) dentro da janela.
  // Atenção: nesse modo o IndexedDB é outro (a origem muda), então os dados não são os mesmos.
  const devUrl = !app.isPackaged && process.env.ELECTRON_DEV_URL;
  mainWindow.loadURL(devUrl || `${ORIGIN}/`);
  mainWindow.on('focus', checkOnFocus); // voltou para o app: procura versão nova (no máximo a cada 10 min)
}

// Só uma janela do app por vez: abrir de novo traz a janela existente para frente.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('br.abner.controle-aportes'); // agrupa certo na barra de tarefas do Windows
    protocol.handle(SCHEME, handleAppProtocol);

    // Permissões (pasta de backup, armazenamento persistente...): só as da lista e só para o próprio app.
    // Microfone: só áudio, só para o app e só quando você clica no 🎤 (ver permissaoPermitida).
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
      callback(permissaoPermitida(permission, details || {}, isOwnUrl(details?.requestingUrl || webContents.getURL() || '')));
    });
    // O app não usa <webview> nem baixa nada da internet sozinho.
    app.on('web-contents-created', (_event, contents) => {
      contents.on('will-attach-webview', event => event.preventDefault());
    });

    buildMenu();
    loadZoom().finally(createWindow);
    iniciarVoz().catch(() => {}); // só olha se o pacote da voz já foi baixado (não carrega nada)
    iniciarOuvir().catch(() => {}); // idem para o reconhecimento de fala (o microfone fica fechado)
    initUpdater(); // procura versão nova no GitHub (não instala sem você clicar e sem backup)
  });

  app.on('will-quit', () => fecharVoz());
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}
