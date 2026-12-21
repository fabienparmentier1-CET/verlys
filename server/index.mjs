import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.mjs';
import { rootDir, uploadsDir } from './db.mjs';
import { clearSessionCookie, destroySession, ensureSuperadmin, getSession } from './auth.mjs';
import { redirect, sendHtml, sendText } from './http.mjs';
import { handleSuperadmin } from '../apps/superadmin/routes.mjs';
import { handleErp } from '../apps/erp/routes.mjs';

ensureSuperadmin();

const contentTypes = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf'
};

async function serveFile(res, filePath) {
  const data = await readFile(filePath);
  res.writeHead(200, { 'Content-Type': contentTypes[path.extname(filePath)] || 'application/octet-stream' });
  res.end(data);
}

async function serveStatic(res, pathName) {
  const roots = [
    ['/dist/', path.join(rootDir, 'dist')],
    ['/assets/', path.join(rootDir, 'assets')],
    ['/uploads/', uploadsDir]
  ];
  for (const [prefix, root] of roots) {
    if (!pathName.startsWith(prefix)) continue;
    const relative = decodeURIComponent(pathName.slice(prefix.length));
    const filePath = path.resolve(root, relative);
    if (!filePath.startsWith(`${root}${path.sep}`)) return false;
    try { await serveFile(res, filePath); return true; } catch { return false; }
  }
  return false;
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathName = url.pathname;
    const session = getSession(req);

    if (pathName === '/' || pathName === '/index.html') {
      if (req.method !== 'GET') { sendText(res, 'Méthode non autorisée.', 405); return; }
      await serveFile(res, path.join(rootDir, 'index.html'));
      return;
    }
    if (pathName === '/connexion') { redirect(res, '/erp/connexion'); return; }
    if (pathName === '/logout' && req.method === 'POST') {
      destroySession(session);
      clearSessionCookie(res);
      redirect(res, '/');
      return;
    }
    if (await serveStatic(res, pathName)) return;
    if (await handleSuperadmin(req, res, url, session)) return;
    if (await handleErp(req, res, url, session)) return;
    sendText(res, 'Page introuvable.', 404);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) sendHtml(res, '<h1>Erreur Verlys</h1><p>Une erreur est survenue. Consultez les logs du serveur.</p>', 500);
    else res.end();
  }
});

server.listen(config.port, config.host, () => {
  console.log(`Verlys disponible sur http://${config.host}:${config.port}`);
  console.log(`ERP : http://${config.host}:${config.port}/erp/connexion`);
  console.log(`Superadmin : http://${config.host}:${config.port}/superadmin/connexion`);
});
