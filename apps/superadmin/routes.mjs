import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { db, transaction, uploadsDir } from '../../server/db.mjs';
import { createSession, hashPassword, setSessionCookie, verifyPassword } from '../../server/auth.mjs';
import { parseForm, redirect, sendHtml, sendText } from '../../server/http.mjs';
import { appLayout, escapeHtml } from '../../server/ui.mjs';
import { seedDemoData } from '../erp/service.mjs';
import { companyDetailPage, companyFormPage, dashboardPage, loginPage } from './views.mjs';

function errorPage(res, session, error, status = 400) {
  const content = `<div class="app-panel"><div class="form-error">${escapeHtml(error.message)}</div><a class="button button--ghost" href="/superadmin">Retour au tableau de bord</a></div>`;
  sendHtml(res, appLayout({ title: 'Erreur', content, session, portal: 'superadmin' }), status);
}

function requireSuperadmin(res, session) {
  if (session?.impersonator_id) {
    redirect(res, '/erp');
    return null;
  }
  if (!session || session.user.role !== 'superadmin') {
    redirect(res, '/superadmin/connexion');
    return null;
  }
  return session;
}

function slugify(name) {
  const base = String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'entreprise';
  let slug = base;
  let suffix = 2;
  while (db.prepare('SELECT id FROM companies WHERE slug = ?').get(slug)) slug = `${base}-${suffix++}`;
  return slug;
}

async function saveLogo(file) {
  if (!file?.filename) return null;
  const types = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  if (!types[file.contentType]) throw new Error('Le logo doit être un PNG, JPG ou WebP.');
  if (file.data.length > 2 * 1024 * 1024) throw new Error('Le logo ne doit pas dépasser 2 Mo.');
  const filename = `${randomBytes(12).toString('hex')}.${types[file.contentType]}`;
  await writeFile(path.join(uploadsDir, filename), file.data);
  return `/uploads/${filename}`;
}

function companyData(fields) {
  const data = Object.fromEntries(fields);
  if (!String(data.name || '').trim()) throw new Error('Le nom de l’entreprise est obligatoire.');
  if (data.siret && !/^\d{14}$/.test(data.siret)) throw new Error('Le SIRET doit contenir 14 chiffres.');
  if (data.primary_color && !/^#[0-9a-f]{6}$/i.test(data.primary_color)) throw new Error('Couleur principale invalide.');
  if (data.accent_color && !/^#[0-9a-f]{6}$/i.test(data.accent_color)) throw new Error('Couleur d’accent invalide.');
  return {
    ...data,
    name: data.name.trim(),
    vat_rate: Number(data.vat_rate || 20),
    active: 1
  };
}

async function createCompany(req, res, session) {
  const { fields, files } = await parseForm(req);
  const data = companyData(fields);
  const logo = await saveLogo(files.logo);
  const adminName = String(fields.get('admin_name') || '').trim();
  const adminEmail = String(fields.get('admin_email') || '').trim().toLowerCase();
  const adminPassword = String(fields.get('admin_password') || '');
  if (!adminName || !adminEmail || !adminPassword) throw new Error('Renseignez le nom, l’email et le mot de passe de l’administrateur initial.');
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail)) throw new Error('Cet email est déjà utilisé.');

  const companyId = transaction(() => {
    const result = db.prepare(`
      INSERT INTO companies (name, slug, logo, primary_color, accent_color, siret, address, email, phone, vat_number, vat_rate)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(data.name, slugify(data.name), logo, data.primary_color, data.accent_color, data.siret || null, data.address || null, data.email || null, data.phone || null, data.vat_number || null, data.vat_rate);
    const id = Number(result.lastInsertRowid);
    db.prepare(`INSERT INTO users (company_id, email, name, password_hash, role, active) VALUES (?, ?, ?, ?, 'admin', 1)`)
      .run(id, adminEmail, adminName, hashPassword(adminPassword));
    db.prepare(`INSERT INTO audit_logs (actor_user_id, company_id, action, target) VALUES (?, ?, 'company.created', ?)`).run(session.user.id, id, data.name);
    return id;
  });
  seedDemoData(companyId);
  redirect(res, `/superadmin/companies/${companyId}`);
}

async function updateCompany(req, res, session, companyId) {
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!company) throw new Error('Entreprise introuvable.');
  const { fields, files } = await parseForm(req);
  const data = companyData(fields);
  const logo = (await saveLogo(files.logo)) || company.logo;
  db.prepare(`
    UPDATE companies SET name = ?, primary_color = ?, accent_color = ?, siret = ?, address = ?, email = ?, phone = ?, vat_number = ?, vat_rate = ?, logo = ?
    WHERE id = ?
  `).run(data.name, data.primary_color, data.accent_color, data.siret || null, data.address || null, data.email || null, data.phone || null, data.vat_number || null, data.vat_rate, logo, companyId);
  db.prepare(`INSERT INTO audit_logs (actor_user_id, company_id, action, target) VALUES (?, ?, 'company.updated', ?)`).run(session.user.id, companyId, data.name);
  redirect(res, `/superadmin/companies/${companyId}`);
}

function impersonate(res, session, companyId) {
  const company = db.prepare('SELECT * FROM companies WHERE id = ? AND active = 1').get(companyId);
  if (!company) throw new Error('Entreprise introuvable ou inactive.');
  const admin = db.prepare("SELECT * FROM users WHERE company_id = ? AND active = 1 ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, id LIMIT 1").get(companyId);
  if (!admin) throw new Error('Cette entreprise n’a aucun utilisateur actif.');
  db.prepare(`
    UPDATE sessions SET user_id = ?, company_id = ?, impersonator_id = ?, original_user_id = ?, original_company_id = ?
    WHERE token_hash = ?
  `).run(admin.id, company.id, session.user.id, session.user.id, session.company_id || null, session.tokenHash);
  db.prepare(`INSERT INTO audit_logs (actor_user_id, impersonator_id, company_id, action, target) VALUES (?, ?, ?, 'erp.impersonation.started', ?)`)
    .run(admin.id, session.user.id, company.id, company.name);
  redirect(res, '/erp');
}

export async function handleSuperadmin(req, res, url, session) {
  const pathName = url.pathname;
  if (!pathName.startsWith('/superadmin')) return false;

  if (pathName === '/superadmin/connexion') {
    if (req.method === 'GET') {
      sendHtml(res, loginPage());
      return true;
    }
    if (req.method === 'POST') {
      const { fields } = await parseForm(req);
      const email = String(fields.get('email') || '').trim().toLowerCase();
      const user = db.prepare("SELECT * FROM users WHERE email = ? AND role = 'superadmin' AND active = 1").get(email);
      if (!user || !verifyPassword(fields.get('password'), user.password_hash)) {
        sendHtml(res, loginPage('Email ou mot de passe incorrect.'), 401);
        return true;
      }
      setSessionCookie(res, createSession(user.id));
      redirect(res, '/superadmin');
      return true;
    }
  }

  const current = requireSuperadmin(res, session);
  if (!current) return true;

  if (pathName === '/superadmin' && req.method === 'GET') {
    const companies = db.prepare(`
      SELECT c.*, COUNT(u.id) AS user_count FROM companies c LEFT JOIN users u ON u.company_id = c.id
      GROUP BY c.id ORDER BY c.created_at DESC
    `).all();
    const stats = {
      companies: db.prepare('SELECT COUNT(*) AS count FROM companies').get().count,
      users: db.prepare('SELECT COUNT(*) AS count FROM users WHERE role != ?').get('superadmin').count,
      active: db.prepare('SELECT COUNT(*) AS count FROM companies WHERE active = 1').get().count
    };
    const audits = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 10').all();
    sendHtml(res, dashboardPage(current, companies, stats, audits));
    return true;
  }

  if (pathName === '/superadmin/companies/new' && req.method === 'GET') {
    sendHtml(res, companyFormPage(current));
    return true;
  }
  if (pathName === '/superadmin/companies' && req.method === 'POST') {
    try { await createCompany(req, res, current); } catch (error) { errorPage(res, current, error); }
    return true;
  }

  const companyMatch = pathName.match(/^\/superadmin\/companies\/(\d+)(?:\/(edit|users|impersonate))?$/);
  if (companyMatch) {
    const companyId = Number(companyMatch[1]);
    const action = companyMatch[2] || '';
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
    if (!company) { sendText(res, 'Entreprise introuvable.', 404); return true; }

    if (!action && req.method === 'GET') {
      const users = db.prepare('SELECT * FROM users WHERE company_id = ? ORDER BY id').all(companyId);
      const audits = db.prepare('SELECT * FROM audit_logs WHERE company_id = ? ORDER BY id DESC LIMIT 15').all(companyId);
      sendHtml(res, companyDetailPage(current, company, users, audits));
      return true;
    }
    if (action === 'edit' && req.method === 'GET') {
      sendHtml(res, companyFormPage(current, company));
      return true;
    }
    if (!action && req.method === 'POST') {
      try { await updateCompany(req, res, current, companyId); } catch (error) { errorPage(res, current, error); }
      return true;
    }
    if (action === 'users' && req.method === 'POST') {
      try {
        const { fields } = await parseForm(req);
        const email = String(fields.get('email') || '').trim().toLowerCase();
        const name = String(fields.get('name') || '').trim();
        const password = String(fields.get('password') || '');
        const role = String(fields.get('role') || 'manager');
        if (!name || !email || !password) throw new Error('Nom, email et mot de passe sont obligatoires.');
        if (!['admin', 'manager', 'sales', 'accountant', 'viewer'].includes(role)) throw new Error('Rôle invalide.');
        if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) throw new Error('Cet email est déjà utilisé.');
        db.prepare(`INSERT INTO users (company_id, email, name, password_hash, role, active) VALUES (?, ?, ?, ?, ?, 1)`)
          .run(companyId, email, name, hashPassword(password), role);
        db.prepare(`INSERT INTO audit_logs (actor_user_id, company_id, action, target) VALUES (?, ?, 'user.created', ?)`).run(current.user.id, companyId, email);
        redirect(res, `/superadmin/companies/${companyId}`);
      } catch (error) { errorPage(res, current, error); }
      return true;
    }
    if (action === 'impersonate' && req.method === 'POST') {
      try { impersonate(res, current, companyId); } catch (error) { errorPage(res, current, error); }
      return true;
    }
  }

  const userMatch = pathName.match(/^\/superadmin\/users\/(\d+)\/toggle$/);
  if (userMatch && req.method === 'POST') {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(userMatch[1]));
    if (!user || user.role === 'superadmin') { sendText(res, 'Utilisateur introuvable.', 404); return true; }
    db.prepare('UPDATE users SET active = ? WHERE id = ?').run(user.active ? 0 : 1, user.id);
    redirect(res, `/superadmin/companies/${user.company_id}`);
    return true;
  }

  sendText(res, 'Page superadmin introuvable.', 404);
  return true;
}
