import { db } from '../../server/db.mjs';
import { createSession, hashPassword, setSessionCookie, verifyPassword } from '../../server/auth.mjs';
import { parseForm, redirect, sendHtml, sendText } from '../../server/http.mjs';
import { createPdf } from '../../server/pdf.mjs';
import { appLayout, escapeHtml, field, formatDate, formatMoney, selectField, statusBadge } from '../../server/ui.mjs';
import * as service from './service.mjs';
import { dashboardPage, documentDetailPage, documentFormPage, formPage, listPage, loginPage, userFormPage, usersPage } from './views.mjs';

function errorPage(res, session, error, status = error.status || 400) {
  const content = `<div class="app-panel"><div class="form-error">${escapeHtml(error.message)}</div><a class="button button--ghost" href="/erp">Retour au tableau de bord</a></div>`;
  sendHtml(res, appLayout({ title: 'Erreur ERP', content, session, portal: 'erp' }), status);
}

function requireErp(res, session) {
  if (!session) { redirect(res, '/erp/connexion'); return null; }
  if (session.user.role === 'superadmin' && !session.impersonator_id) { redirect(res, '/superadmin'); return null; }
  if (!session.company_id || !session.company) { redirect(res, '/erp/connexion'); return null; }
  return session;
}

function canWrite(session) {
  return Boolean(session.impersonator_id) || session.user.role !== 'viewer';
}

function requireWrite(res, session) {
  if (canWrite(session)) return true;
  const error = new Error('Votre rôle est en lecture seule.');
  error.status = 403;
  throw error;
}

function canManageUsers(session) {
  return Boolean(session.impersonator_id) || session.user.role === 'admin';
}

function readItems(fields) {
  const productIds = fields.getAll('product_id');
  const descriptions = fields.getAll('description');
  const quantities = fields.getAll('quantity');
  const prices = fields.getAll('unit_price');
  return productIds.map((product_id, index) => ({
    product_id, description: descriptions[index] || '', quantity: quantities[index] || '', unit_price: prices[index] || ''
  }));
}

function dataFrom(fields) {
  return Object.fromEntries(fields);
}

function activeValue(fields) {
  return fields.get('active') ? '1' : '0';
}

function clientFields(client = {}) {
  return `${field('Nom / raison sociale', 'name', client.name || '', { required: true })}${field('Email', 'email', client.email || '', { type: 'email' })}${field('Téléphone', 'phone', client.phone || '')}${field('SIRET', 'siret', client.siret || '')}${field('Adresse', 'address', client.address || '', { textarea: true })}${field('Notes', 'notes', client.notes || '', { textarea: true })}`;
}

function productFields(product = {}) {
  return `${field('Nom du produit', 'name', product.name || '', { required: true })}${field('Référence / SKU', 'sku', product.sku || '', { required: true })}${field('Description', 'description', product.description || '', { textarea: true })}${field('Prix unitaire (€)', 'unit_price', product.unit_price ?? 0, { type: 'number' })}${field('Stock initial / stock', 'stock', product.stock ?? 0, { type: 'number' })}${field('Stock minimum', 'min_stock', product.min_stock ?? 0, { type: 'number' })}${field('Unité', 'unit', product.unit || 'unité')}<label>Actif<input type="checkbox" name="active" value="1" ${product.active === undefined || product.active ? 'checked' : ''}></label>`;
}

function tariffFields(tariff = {}, products) {
  return `${selectField('Produit', 'product_id', products.map((product) => ({ value: product.id, label: `${product.name} (${product.sku})` })), tariff.product_id || '', true)}${field('Nom du tarif', 'name', tariff.name || '', { required: true })}${field('Prix (€)', 'price', tariff.price ?? 0, { type: 'number' })}<label>Actif<input type="checkbox" name="active" value="1" ${tariff.active === undefined || tariff.active ? 'checked' : ''}></label>`;
}

async function handleLogin(req, res, pathName) {
  if (pathName !== '/erp/connexion') return false;
  if (req.method === 'GET') { sendHtml(res, loginPage()); return true; }
  if (req.method === 'POST') {
    const { fields } = await parseForm(req);
    const email = String(fields.get('email') || '').trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email = ? AND company_id IS NOT NULL AND active = 1').get(email);
    const company = user ? db.prepare('SELECT * FROM companies WHERE id = ? AND active = 1').get(user.company_id) : null;
    if (!user || !company || !verifyPassword(fields.get('password'), user.password_hash)) {
      sendHtml(res, loginPage('Email ou mot de passe incorrect.'), 401);
      return true;
    }
    setSessionCookie(res, createSession(user.id, user.company_id));
    redirect(res, '/erp');
    return true;
  }
  return false;
}

async function handleUsers(req, res, url, session) {
  const pathName = url.pathname;
  if (pathName === '/erp/users/new' && req.method === 'GET') {
    if (!canManageUsers(session)) { sendText(res, 'Accès refusé.', 403); return true; }
    sendHtml(res, userFormPage(session));
    return true;
  }
  if (pathName === '/erp/users' && req.method === 'GET') {
    if (!canManageUsers(session)) { sendText(res, 'Accès refusé.', 403); return true; }
    const users = db.prepare('SELECT * FROM users WHERE company_id = ? ORDER BY id').all(session.company_id);
    sendHtml(res, usersPage(session, users));
    return true;
  }
  if (pathName === '/erp/users' && req.method === 'POST') {
    if (!canManageUsers(session) || !requireWrite(res, session)) return true;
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
        .run(session.company_id, email, name, hashPassword(password), role);
      redirect(res, '/erp/users');
    } catch (error) { errorPage(res, session, error); }
    return true;
  }
  const match = pathName.match(/^\/erp\/users\/(\d+)\/toggle$/);
  if (match && req.method === 'POST') {
    if (!canManageUsers(session)) { sendText(res, 'Accès refusé.', 403); return true; }
    const user = db.prepare('SELECT * FROM users WHERE id = ? AND company_id = ?').get(Number(match[1]), session.company_id);
    if (!user) { sendText(res, 'Utilisateur introuvable.', 404); return true; }
    if (user.id === session.user.id) { sendText(res, 'Vous ne pouvez pas désactiver votre propre compte.', 400); return true; }
    db.prepare('UPDATE users SET active = ? WHERE id = ?').run(user.active ? 0 : 1, user.id);
    redirect(res, '/erp/users');
    return true;
  }
  return false;
}

async function handleClients(req, res, url, session) {
  const pathName = url.pathname;
  if (pathName === '/erp/clients' && req.method === 'GET') {
    const rows = service.listClients(session.company_id).map((client) => `<tr><td><a href="/erp/clients/${client.id}/edit"><strong>${escapeHtml(client.name)}</strong></a></td><td>${escapeHtml(client.email || '—')}<small>${escapeHtml(client.phone || '')}</small></td><td>${escapeHtml(client.siret || '—')}</td><td><a class="button button--ghost button--small" href="/erp/clients/${client.id}/edit">Modifier</a></td></tr>`);
    sendHtml(res, listPage({ session, title: 'Clients', subtitle: 'Vos clients et leurs coordonnées.', active: 'clients', newHref: canWrite(session) ? '/erp/clients/new' : '', headers: ['Client', 'Contact', 'SIRET', 'Actions'], rows }));
    return true;
  }
  if (pathName === '/erp/clients/new' && req.method === 'GET' && requireWrite(res, session)) {
    sendHtml(res, formPage({ session, title: 'Nouveau client', subtitle: 'Ajoutez un client à votre ERP.', action: '/erp/clients', fields: clientFields(), cancelHref: '/erp/clients' }));
    return true;
  }
  if (pathName === '/erp/clients' && req.method === 'POST' && requireWrite(res, session)) {
    try { const { fields } = await parseForm(req); const id = service.createClient(session.company_id, dataFrom(fields)); redirect(res, `/erp/clients/${id}/edit`); } catch (error) { errorPage(res, session, error); }
    return true;
  }
  const match = pathName.match(/^\/erp\/clients\/(\d+)\/edit$/);
  if (match) {
    const client = service.getClient(session.company_id, Number(match[1]));
    if (!client) { sendText(res, 'Client introuvable.', 404); return true; }
    if (req.method === 'GET' && requireWrite(res, session)) {
      sendHtml(res, formPage({ session, title: `Modifier ${client.name}`, subtitle: 'Coordonnées du client.', action: `/erp/clients/${client.id}`, fields: clientFields(client), cancelHref: '/erp/clients' }));
      return true;
    }
    if (req.method === 'POST' && requireWrite(res, session)) {
      try { const { fields } = await parseForm(req); service.updateClient(session.company_id, client.id, dataFrom(fields)); redirect(res, '/erp/clients'); } catch (error) { errorPage(res, session, error); }
      return true;
    }
  }
  return false;
}

async function handleProducts(req, res, url, session) {
  const pathName = url.pathname;
  if (pathName === '/erp/products' && req.method === 'GET') {
    const rows = service.listProducts(session.company_id).map((product) => `<tr><td><a href="/erp/products/${product.id}/edit"><strong>${escapeHtml(product.name)}</strong></a><small>${escapeHtml(product.sku)}</small></td><td>${formatMoney(product.unit_price)}</td><td class="${product.stock <= product.min_stock ? 'stock-low' : ''}">${escapeHtml(product.stock)} ${escapeHtml(product.unit)}</td><td>${product.active ? 'Actif' : 'Inactif'}</td><td><a class="button button--ghost button--small" href="/erp/products/${product.id}/edit">Modifier</a></td></tr>`);
    sendHtml(res, listPage({ session, title: 'Produits et stock', subtitle: 'Catalogue, prix et niveaux de stock.', active: 'products', newHref: canWrite(session) ? '/erp/products/new' : '', headers: ['Produit', 'Prix', 'Stock', 'État', 'Actions'], rows }));
    return true;
  }
  if (pathName === '/erp/products/new' && req.method === 'GET' && requireWrite(res, session)) {
    sendHtml(res, formPage({ session, title: 'Nouveau produit', subtitle: 'Renseignez les données initiales et le stock.', action: '/erp/products', fields: productFields(), cancelHref: '/erp/products' }));
    return true;
  }
  if (pathName === '/erp/products' && req.method === 'POST' && requireWrite(res, session)) {
    try { const { fields } = await parseForm(req); const data = { ...dataFrom(fields), active: activeValue(fields) }; const id = service.createProduct(session.company_id, data); redirect(res, `/erp/products/${id}/edit`); } catch (error) { errorPage(res, session, error); }
    return true;
  }
  const match = pathName.match(/^\/erp\/products\/(\d+)\/edit$/);
  if (match) {
    const product = service.getProduct(session.company_id, Number(match[1]));
    if (!product) { sendText(res, 'Produit introuvable.', 404); return true; }
    if (req.method === 'GET' && requireWrite(res, session)) {
      sendHtml(res, formPage({ session, title: `Modifier ${product.name}`, subtitle: 'Catalogue et stock.', action: `/erp/products/${product.id}`, fields: productFields(product), cancelHref: '/erp/products' }));
      return true;
    }
    if (req.method === 'POST' && requireWrite(res, session)) {
      try { const { fields } = await parseForm(req); service.updateProduct(session.company_id, product.id, { ...dataFrom(fields), active: activeValue(fields) }); redirect(res, '/erp/products'); } catch (error) { errorPage(res, session, error); }
      return true;
    }
  }
  return false;
}

async function handleTariffs(req, res, url, session) {
  const pathName = url.pathname;
  if (pathName === '/erp/tariffs' && req.method === 'GET') {
    const rows = service.listTariffs(session.company_id).map((tariff) => `<tr><td><strong>${escapeHtml(tariff.name)}</strong></td><td>${escapeHtml(tariff.product_name)}<small>${escapeHtml(tariff.sku)}</small></td><td>${formatMoney(tariff.price)}</td><td>${tariff.active ? 'Actif' : 'Inactif'}</td><td><a class="button button--ghost button--small" href="/erp/tariffs/${tariff.id}/edit">Modifier</a></td></tr>`);
    sendHtml(res, listPage({ session, title: 'Tarifs', subtitle: 'Vos grilles de prix par produit.', active: 'tariffs', newHref: canWrite(session) ? '/erp/tariffs/new' : '', headers: ['Tarif', 'Produit', 'Prix', 'État', 'Actions'], rows }));
    return true;
  }
  if (pathName === '/erp/tariffs/new' && req.method === 'GET' && requireWrite(res, session)) {
    sendHtml(res, formPage({ session, title: 'Nouveau tarif', subtitle: 'Associez un prix à un produit.', action: '/erp/tariffs', fields: tariffFields({}, service.listProducts(session.company_id)), cancelHref: '/erp/tariffs' }));
    return true;
  }
  if (pathName === '/erp/tariffs' && req.method === 'POST' && requireWrite(res, session)) {
    try { const { fields } = await parseForm(req); const id = service.createTariff(session.company_id, { ...dataFrom(fields), active: activeValue(fields) }); redirect(res, `/erp/tariffs/${id}/edit`); } catch (error) { errorPage(res, session, error); }
    return true;
  }
  const match = pathName.match(/^\/erp\/tariffs\/(\d+)\/edit$/);
  if (match) {
    const tariff = service.getTariff(session.company_id, Number(match[1]));
    if (!tariff) { sendText(res, 'Tarif introuvable.', 404); return true; }
    if (req.method === 'GET' && requireWrite(res, session)) {
      sendHtml(res, formPage({ session, title: `Modifier ${tariff.name}`, subtitle: 'Grille de prix.', action: `/erp/tariffs/${tariff.id}`, fields: tariffFields(tariff, service.listProducts(session.company_id)), cancelHref: '/erp/tariffs' }));
      return true;
    }
    if (req.method === 'POST' && requireWrite(res, session)) {
      try { const { fields } = await parseForm(req); service.updateTariff(session.company_id, tariff.id, { ...dataFrom(fields), active: activeValue(fields) }); redirect(res, '/erp/tariffs'); } catch (error) { errorPage(res, session, error); }
      return true;
    }
  }
  return false;
}

async function handleQuotes(req, res, url, session) {
  const pathName = url.pathname;
  if (pathName === '/erp/quotes' && req.method === 'GET') {
    const quotes = db.prepare('SELECT q.*, c.name AS client_name FROM quotes q JOIN clients c ON c.id = q.client_id WHERE q.company_id = ? ORDER BY q.id DESC').all(session.company_id);
    const rows = quotes.map((quote) => `<tr><td><a href="/erp/quotes/${quote.id}"><strong>${escapeHtml(quote.number)}</strong></a></td><td>${escapeHtml(quote.client_name)}</td><td>${statusBadge(quote.status)}</td><td>${formatDate(quote.issue_date)}</td></tr>`);
    sendHtml(res, listPage({ session, title: 'Devis', subtitle: 'Créez et suivez vos propositions.', active: 'quotes', newHref: canWrite(session) ? '/erp/quotes/new' : '', headers: ['Numéro', 'Client', 'Statut', 'Date'], rows }));
    return true;
  }
  if (pathName === '/erp/quotes/new' && req.method === 'GET' && requireWrite(res, session)) {
    sendHtml(res, documentFormPage({ session, type: 'quote', clients: service.listClients(session.company_id), products: service.listProducts(session.company_id) }));
    return true;
  }
  if (pathName === '/erp/quotes' && req.method === 'POST' && requireWrite(res, session)) {
    try { const { fields } = await parseForm(req); const id = service.createQuote(session.company_id, { ...dataFrom(fields), items: readItems(fields) }); redirect(res, `/erp/quotes/${id}`); } catch (error) { errorPage(res, session, error); }
    return true;
  }
  const match = pathName.match(/^\/erp\/quotes\/(\d+)(?:\/(convert))?$/);
  if (match) {
    const quote = service.getQuote(session.company_id, Number(match[1]));
    if (!quote) { sendText(res, 'Devis introuvable.', 404); return true; }
    if (!match[2] && req.method === 'GET') {
      const actions = canWrite(session) && quote.status !== 'accepted' ? `<form method="post" action="/erp/quotes/${quote.id}/convert"><button class="button button--primary" type="submit">Convertir en commande</button></form>` : '';
      sendHtml(res, documentDetailPage({ session, type: 'quote', document: quote, actions }));
      return true;
    }
    if (match[2] === 'convert' && req.method === 'POST' && requireWrite(res, session)) {
      try { const orderId = service.convertQuoteToOrder(session.company_id, quote.id); redirect(res, `/erp/orders/${orderId}`); } catch (error) { errorPage(res, session, error); }
      return true;
    }
  }
  return false;
}

async function handleOrders(req, res, url, session) {
  const pathName = url.pathname;
  if (pathName === '/erp/orders' && req.method === 'GET') {
    const orders = db.prepare('SELECT o.*, c.name AS client_name FROM orders o JOIN clients c ON c.id = o.client_id WHERE o.company_id = ? ORDER BY o.id DESC').all(session.company_id);
    const rows = orders.map((order) => `<tr><td><a href="/erp/orders/${order.id}"><strong>${escapeHtml(order.number)}</strong></a></td><td>${escapeHtml(order.client_name)}</td><td>${statusBadge(order.status)}</td><td>${formatDate(order.order_date)}</td></tr>`);
    sendHtml(res, listPage({ session, title: 'Commandes', subtitle: 'Préparez les commandes et suivez leur livraison.', active: 'orders', newHref: canWrite(session) ? '/erp/orders/new' : '', headers: ['Numéro', 'Client', 'Statut', 'Date'], rows }));
    return true;
  }
  if (pathName === '/erp/orders/new' && req.method === 'GET' && requireWrite(res, session)) {
    const quotes = db.prepare('SELECT id, number FROM quotes WHERE company_id = ? ORDER BY number').all(session.company_id);
    sendHtml(res, documentFormPage({ session, type: 'order', clients: service.listClients(session.company_id), products: service.listProducts(session.company_id), quotes }));
    return true;
  }
  if (pathName === '/erp/orders' && req.method === 'POST' && requireWrite(res, session)) {
    try { const { fields } = await parseForm(req); const id = service.createOrder(session.company_id, { ...dataFrom(fields), items: readItems(fields) }); redirect(res, `/erp/orders/${id}`); } catch (error) { errorPage(res, session, error); }
    return true;
  }
  const match = pathName.match(/^\/erp\/orders\/(\d+)(?:\/(status|delivery-note|invoice))?$/);
  if (match) {
    const order = service.getOrder(session.company_id, Number(match[1]));
    if (!order) { sendText(res, 'Commande introuvable.', 404); return true; }
    const action = match[2] || '';
    if (!action && req.method === 'GET') {
      const delivery = db.prepare('SELECT id, number, status FROM delivery_notes WHERE order_id = ?').get(order.id);
      const invoice = db.prepare('SELECT id, number, status FROM invoices WHERE order_id = ?').get(order.id);
      const actions = [];
      if (canWrite(session)) {
        if (order.status === 'draft') actions.push(`<form method="post" action="/erp/orders/${order.id}/status"><input type="hidden" name="status" value="preparing"><button class="button button--primary" type="submit">Commencer la préparation</button></form>`);
        if (order.status === 'preparing') actions.push(`<form method="post" action="/erp/orders/${order.id}/status"><input type="hidden" name="status" value="ready"><button class="button button--primary" type="submit">Marquer prête</button></form>`);
        if (order.status === 'ready') {
          actions.push(`<form method="post" action="/erp/orders/${order.id}/status"><input type="hidden" name="status" value="preparing"><button class="button button--ghost" type="submit">Retour en préparation</button></form>`);
          if (!delivery) actions.push(`<form method="post" action="/erp/orders/${order.id}/delivery-note"><button class="button button--primary" type="submit">Créer le bon de livraison</button></form>`);
        }
        if (order.status === 'delivered' && !invoice) actions.push(`<form method="post" action="/erp/orders/${order.id}/invoice"><button class="button button--primary" type="submit">Créer la facture</button></form>`);
      }
      if (delivery) actions.push(`<a class="button button--ghost" href="/erp/delivery-notes/${delivery.id}">Bon ${escapeHtml(delivery.number)}</a>`);
      if (invoice) actions.push(`<a class="button button--ghost" href="/erp/invoices/${invoice.id}">Facture ${escapeHtml(invoice.number)}</a>`);
      sendHtml(res, documentDetailPage({ session, type: 'order', document: order, actions: actions.join('') }));
      return true;
    }
    if (action === 'status' && req.method === 'POST' && requireWrite(res, session)) {
      try { const { fields } = await parseForm(req); service.updateOrderStatus(session.company_id, order.id, fields.get('status')); redirect(res, `/erp/orders/${order.id}`); } catch (error) { errorPage(res, session, error); }
      return true;
    }
    if (action === 'delivery-note' && req.method === 'POST' && requireWrite(res, session)) {
      try { const noteId = service.createDeliveryNote(session.company_id, order.id); redirect(res, `/erp/delivery-notes/${noteId}`); } catch (error) { errorPage(res, session, error); }
      return true;
    }
    if (action === 'invoice' && req.method === 'POST' && requireWrite(res, session)) {
      try { const invoiceId = service.createInvoice(session.company_id, order.id); redirect(res, `/erp/invoices/${invoiceId}`); } catch (error) { errorPage(res, session, error); }
      return true;
    }
  }
  return false;
}

async function handleDeliveryNotes(req, res, url, session) {
  const pathName = url.pathname;
  if (pathName === '/erp/delivery-notes' && req.method === 'GET') {
    const notes = db.prepare('SELECT d.*, o.number AS order_number, c.name AS client_name FROM delivery_notes d JOIN orders o ON o.id = d.order_id JOIN clients c ON c.id = o.client_id WHERE d.company_id = ? ORDER BY d.id DESC').all(session.company_id);
    const rows = notes.map((note) => `<tr><td><a href="/erp/delivery-notes/${note.id}"><strong>${escapeHtml(note.number)}</strong></a></td><td>${escapeHtml(note.order_number)}<small>${escapeHtml(note.client_name)}</small></td><td>${statusBadge(note.status)}</td><td>${formatDate(note.created_at)}</td></tr>`);
    sendHtml(res, listPage({ session, title: 'Bons de livraison', subtitle: 'La validation du bon décrémente le stock.', active: 'delivery-notes', headers: ['Numéro', 'Commande / client', 'Statut', 'Date'], rows }));
    return true;
  }
  const match = pathName.match(/^\/erp\/delivery-notes\/(\d+)(?:\/(validate))?$/);
  if (match) {
    const note = service.getDeliveryNote(session.company_id, Number(match[1]));
    if (!note) { sendText(res, 'Bon de livraison introuvable.', 404); return true; }
    if (!match[2] && req.method === 'GET') {
      const invoice = db.prepare('SELECT id, number FROM invoices WHERE order_id = ?').get(note.order_id);
      const actions = note.status === 'draft' && canWrite(session) ? `<form method="post" action="/erp/delivery-notes/${note.id}/validate"><button class="button button--primary" type="submit">Valider la livraison et décrémenter le stock</button></form>` : '';
      sendHtml(res, documentDetailPage({ session, type: 'delivery', document: note, actions: `${actions}${invoice ? `<a class="button button--ghost" href="/erp/invoices/${invoice.id}">Voir la facture</a>` : ''}` }));
      return true;
    }
    if (match[2] === 'validate' && req.method === 'POST' && requireWrite(res, session)) {
      try { service.validateDeliveryNote(session.company_id, note.id); redirect(res, `/erp/delivery-notes/${note.id}`); } catch (error) { errorPage(res, session, error); }
      return true;
    }
  }
  return false;
}

async function handleInvoices(req, res, url, session) {
  const pathName = url.pathname;
  if (pathName === '/erp/invoices' && req.method === 'GET') {
    const invoices = db.prepare('SELECT * FROM invoices WHERE company_id = ? ORDER BY id DESC').all(session.company_id);
    const rows = invoices.map((invoice) => `<tr><td><a href="/erp/invoices/${invoice.id}"><strong>${escapeHtml(invoice.number)}</strong></a></td><td>${formatDate(invoice.issue_date)}</td><td>${statusBadge(invoice.status)}</td><td>${formatMoney(invoice.total_ttc)}</td><td><a class="button button--ghost button--small" href="/erp/invoices/${invoice.id}/pdf">PDF</a></td></tr>`);
    sendHtml(res, listPage({ session, title: 'Factures', subtitle: 'Facturation TVA et numérotation automatique.', active: 'invoices', headers: ['Numéro', 'Date', 'Statut', 'Total TTC', 'Export'], rows }));
    return true;
  }
  const match = pathName.match(/^\/erp\/invoices\/(\d+)(?:\/(pdf|paid))?$/);
  if (match) {
    const invoice = service.getInvoice(session.company_id, Number(match[1]));
    if (!invoice) { sendText(res, 'Facture introuvable.', 404); return true; }
    if (match[2] === 'pdf' && req.method === 'GET') {
      const company = session.company;
      const lines = [
        `${company.name}${company.siret ? ` — SIRET ${company.siret}` : ''}`,
        `${company.address || ''} ${company.email || ''}`,
        `Client : ${invoice.client_name}`,
        `Commande : ${invoice.order_number}`,
        ...invoice.items.map((item) => `${item.description} × ${item.quantity} — ${formatMoney(item.unit_price)}`),
        `Total HT : ${formatMoney(invoice.total_ht)}`,
        `TVA : ${formatMoney(invoice.total_tva)}`,
        `Total TTC : ${formatMoney(invoice.total_ttc)}`,
        `Échéance : ${formatDate(invoice.due_date)}`
      ];
      const pdf = createPdf(`Facture ${invoice.number}`, lines);
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${invoice.number}.pdf"` });
      res.end(pdf);
      return true;
    }
    if (match[2] === 'paid' && req.method === 'POST' && requireWrite(res, session)) {
      db.prepare("UPDATE invoices SET status = 'paid' WHERE id = ? AND company_id = ?").run(invoice.id, session.company_id);
      redirect(res, `/erp/invoices/${invoice.id}`);
      return true;
    }
    if (!match[2] && req.method === 'GET') {
      const actions = `${invoice.status !== 'paid' && canWrite(session) ? `<form method="post" action="/erp/invoices/${invoice.id}/paid"><button class="button button--primary" type="submit">Marquer payée</button></form>` : ''}<a class="button button--ghost" href="/erp/invoices/${invoice.id}/pdf">Télécharger le PDF</a>`;
      sendHtml(res, documentDetailPage({ session, type: 'invoice', document: invoice, actions }));
      return true;
    }
  }
  return false;
}

export async function handleErp(req, res, url, session) {
  const pathName = url.pathname;
  if (!pathName.startsWith('/erp')) return false;
  if (await handleLogin(req, res, pathName)) return true;

  if (pathName === '/erp/impersonation/stop' && req.method === 'POST') {
    if (session?.impersonator_id) {
      const originalUserId = session.original_user_id;
      const companyId = session.company_id;
      db.prepare(`INSERT INTO audit_logs (actor_user_id, impersonator_id, company_id, action, target) VALUES (?, ?, ?, 'erp.impersonation.stopped', ?)`)
        .run(originalUserId, session.impersonator_id, companyId, session.company.name);
      db.prepare(`UPDATE sessions SET user_id = original_user_id, company_id = original_company_id, impersonator_id = NULL, original_user_id = NULL, original_company_id = NULL WHERE token_hash = ?`).run(session.tokenHash);
    }
    redirect(res, session?.impersonator_id ? '/superadmin' : '/erp');
    return true;
  }

  const current = requireErp(res, session);
  if (!current) return true;

  try {
    if (pathName === '/erp' && req.method === 'GET') {
      const stats = {
        clients: db.prepare('SELECT COUNT(*) AS count FROM clients WHERE company_id = ?').get(current.company_id).count,
        products: db.prepare('SELECT COUNT(*) AS count FROM products WHERE company_id = ?').get(current.company_id).count,
        orders: db.prepare('SELECT COUNT(*) AS count FROM orders WHERE company_id = ?').get(current.company_id).count,
        invoiced: db.prepare("SELECT COALESCE(SUM(total_ttc), 0) AS total FROM invoices WHERE company_id = ? AND status = 'paid'").get(current.company_id).total
      };
      const recentOrders = db.prepare('SELECT o.*, c.name AS client_name FROM orders o JOIN clients c ON c.id = o.client_id WHERE o.company_id = ? ORDER BY o.id DESC LIMIT 5').all(current.company_id);
      sendHtml(res, dashboardPage(current, stats, recentOrders));
      return true;
    }
    if (await handleUsers(req, res, url, current)) return true;
    if (await handleClients(req, res, url, current)) return true;
    if (await handleProducts(req, res, url, current)) return true;
    if (await handleTariffs(req, res, url, current)) return true;
    if (await handleQuotes(req, res, url, current)) return true;
    if (await handleOrders(req, res, url, current)) return true;
    if (await handleDeliveryNotes(req, res, url, current)) return true;
    if (await handleInvoices(req, res, url, current)) return true;
  } catch (error) {
    errorPage(res, current, error);
    return true;
  }
  sendText(res, 'Page ERP introuvable.', 404);
  return true;
}
