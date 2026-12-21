import { appLayout, authLayout, escapeHtml, field, formatDate, formatMoney, pageHeader, roleLabel, selectField, statusBadge } from '../../server/ui.mjs';

export function loginPage(error = '') {
  return authLayout({ title: 'Connexion entreprise', action: '/erp/connexion', error, portal: 'erp' });
}

export function dashboardPage(session, stats, recentOrders) {
  const rows = recentOrders.map((order) => `<tr><td><a href="/erp/orders/${order.id}"><strong>${escapeHtml(order.number)}</strong></a></td><td>${escapeHtml(order.client_name)}</td><td>${statusBadge(order.status)}</td><td>${formatDate(order.order_date)}</td></tr>`).join('');
  const content = `
    ${pageHeader(`Bonjour ${session.user.name}`, `${session.company.name} — votre espace ERP.`)}
    <section class="stats-grid">
      <article class="stat-card"><span>Clients</span><strong>${stats.clients}</strong></article>
      <article class="stat-card"><span>Produits</span><strong>${stats.products}</strong></article>
      <article class="stat-card"><span>Commandes</span><strong>${stats.orders}</strong></article>
      <article class="stat-card"><span>Chiffre facturé</span><strong>${formatMoney(stats.invoiced)}</strong></article>
    </section>
    <section class="app-panel"><div class="panel-heading"><h2>Commandes récentes</h2><a href="/erp/orders">Voir toutes</a></div>
      <div class="table-wrap"><table><thead><tr><th>Numéro</th><th>Client</th><th>Statut</th><th>Date</th></tr></thead><tbody>${rows || '<tr><td colspan="4">Aucune commande.</td></tr>'}</tbody></table></div>
    </section>`;
  return appLayout({ title: 'Tableau de bord ERP', content, session, portal: 'erp', list: true });
}

export function listPage({ session, title, subtitle, active, newHref = '', newLabel = '＋ Nouveau', headers, rows, empty = 'Aucun élément.' }) {
  const content = `
    ${pageHeader(title, subtitle, newHref ? `<a class="button button--primary" href="${escapeHtml(newHref)}">${escapeHtml(newLabel)}</a>` : '')}
    <section class="app-panel"><div class="table-wrap"><table><thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${headers.length}">${escapeHtml(empty)}</td></tr>`}</tbody></table></div></section>`;
  return appLayout({ title, content, session, portal: 'erp', active, list: true });
}

export function formPage({ session, title, subtitle, action, fields, items = '', submitLabel = 'Enregistrer', cancelHref }) {
  const content = `
    ${pageHeader(title, subtitle)}
    <form method="post" action="${escapeHtml(action)}" class="stack-form">
      <section class="app-panel"><div class="form-grid">${fields}</div></section>
      ${items}
      <div class="form-actions"><button class="button button--primary" type="submit">${escapeHtml(submitLabel)}</button><a class="button button--ghost" href="${escapeHtml(cancelHref)}">Annuler</a></div>
    </form>`;
  return appLayout({ title, content, session, portal: 'erp' });
}

export function itemsEditor(products, items = []) {
  const rows = [...items, ...Array.from({ length: Math.max(1, 3 - items.length) }, () => ({}))].map((item) => `
    <div class="item-row">
      <select name="product_id" data-product-select><option value="">— Produit —</option>${products.map((product) => `<option value="${product.id}" data-price="${product.unit_price}" ${String(item.product_id) === String(product.id) ? 'selected' : ''}>${escapeHtml(product.name)} (${escapeHtml(product.sku)})</option>`).join('')}</select>
      <input name="description" value="${escapeHtml(item.description || '')}" placeholder="Description">
      <input type="number" name="quantity" min="0.01" step="any" value="${escapeHtml(item.quantity ?? '')}" placeholder="Qté">
      <input type="number" name="unit_price" min="0" step="0.01" value="${escapeHtml(item.unit_price ?? '')}" placeholder="Prix">
      <button type="button" class="button button--ghost button--small" data-remove-item>Retirer</button>
    </div>`).join('');
  return `<section class="app-panel"><div class="panel-heading"><h2>Lignes du document</h2><button class="button button--ghost button--small" type="button" data-add-item>＋ Ajouter une ligne</button></div><div id="items-editor">${rows}</div></section>`;
}

export function documentFormPage({ session, type, clients, products, quotes = [] }) {
  const isQuote = type === 'quote';
  const title = isQuote ? 'Nouveau devis' : 'Nouvelle commande';
  const clientField = selectField('Client', 'client_id', clients.map((client) => ({ value: client.id, label: client.name })), '', true);
  const dateField = isQuote
    ? `${field('Date du devis', 'issue_date', new Date().toISOString().slice(0, 10), { type: 'date', required: true })}${field('Validité jusqu’au', 'valid_until', '', { type: 'date' })}`
    : `${field('Date de commande', 'order_date', new Date().toISOString().slice(0, 10), { type: 'date', required: true })}${selectField('Devis lié', 'quote_id', quotes.map((quote) => ({ value: quote.id, label: quote.number })), '')}`;
  const fields = `${clientField}${dateField}${field(isQuote ? 'Notes du devis' : 'Notes de commande', 'notes', '', { textarea: true })}`;
  return formPage({
    session, title, subtitle: isQuote ? 'Créez un devis à convertir ensuite en commande.' : 'Créez une commande à préparer puis à livrer.',
    action: isQuote ? '/erp/quotes' : '/erp/orders', fields, items: itemsEditor(products), submitLabel: isQuote ? 'Créer le devis' : 'Créer la commande', cancelHref: isQuote ? '/erp/quotes' : '/erp/orders'
  });
}

function itemsTable(items) {
  return `<div class="table-wrap"><table><thead><tr><th>Description</th><th>Quantité</th><th>Prix unit.</th><th>Total</th></tr></thead><tbody>${items.map((item) => `<tr><td>${escapeHtml(item.description)}</td><td>${escapeHtml(item.quantity)}</td><td>${formatMoney(item.unit_price)}</td><td>${formatMoney(item.quantity * item.unit_price)}</td></tr>`).join('')}</tbody></table></div>`;
}

export function documentDetailPage({ session, type, document, actions = '' }) {
  const labels = { quote: 'Devis', order: 'Commande', delivery: 'Bon de livraison', invoice: 'Facture' };
  const title = labels[type];
  const totalHt = document.items?.reduce((sum, item) => sum + item.quantity * item.unit_price, 0) || 0;
  const totals = type === 'invoice'
    ? `<div class="document-totals"><span>Total HT <strong>${formatMoney(document.total_ht)}</strong></span><span>TVA <strong>${formatMoney(document.total_tva)}</strong></span><span>Total TTC <strong>${formatMoney(document.total_ttc)}</strong></span></div>`
    : `<div class="document-totals"><span>Total HT <strong>${formatMoney(totalHt)}</strong></span></div>`;
  const content = `
    ${pageHeader(`${title} ${document.number}`, `${document.client_name || ''} · ${formatDate(document.issue_date || document.order_date || document.created_at)}`, actions)}
    <section class="app-panel document-meta"><div><span>Statut</span>${statusBadge(document.status)}</div><div><span>Client</span><strong>${escapeHtml(document.client_name || '')}</strong></div>${document.order_number ? `<div><span>Commande</span><a href="/erp/orders/${document.order_id}">${escapeHtml(document.order_number)}</a></div>` : ''}</div>
    ${document.notes ? `<section class="app-panel"><h2>Notes</h2><p>${escapeHtml(document.notes)}</p></section>` : ''}
    <section class="app-panel"><div class="panel-heading"><h2>Lignes</h2></div>${itemsTable(document.items || [])}</section>
    ${totals}`;
  return appLayout({ title: `${title} ${document.number}`, content, session, portal: 'erp', active: type === 'quote' ? 'quotes' : type === 'order' ? 'orders' : type === 'invoice' ? 'invoices' : 'delivery-notes' });
}

export function usersPage(session, users) {
  const rows = users.map((user) => `<tr><td><strong>${escapeHtml(user.name)}</strong><small>${escapeHtml(user.email)}</small></td><td>${escapeHtml(roleLabel(user.role))}</td><td>${user.active ? 'Active' : 'Désactivé'}</td><td><form method="post" action="/erp/users/${user.id}/toggle"><button class="button button--ghost button--small" type="submit">${user.active ? 'Désactiver' : 'Activer'}</button></form></td></tr>`).join('');
  const content = `
    ${pageHeader('Utilisateurs de l’entreprise', 'Gérez les comptes et les rôles de votre espace.', `<a class="button button--primary" href="/erp/users/new">＋ Nouvel utilisateur</a>`)}
    <section class="app-panel"><div class="table-wrap"><table><thead><tr><th>Utilisateur</th><th>Rôle</th><th>État</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  return appLayout({ title: 'Utilisateurs', content, session, portal: 'erp', active: 'users', list: true });
}

export function userFormPage(session) {
  const fields = `${field('Nom complet', 'name', '', { required: true })}${field('Email', 'email', '', { type: 'email', required: true })}${field('Mot de passe initial', 'password', '', { type: 'password', required: true })}
    ${selectField('Rôle', 'role', [{ value: 'admin', label: 'Admin entreprise' }, { value: 'manager', label: 'Gestionnaire' }, { value: 'sales', label: 'Commercial' }, { value: 'accountant', label: 'Comptable' }, { value: 'viewer', label: 'Lecture seule' }], 'manager', true)}`;
  return formPage({ session, title: 'Nouvel utilisateur', subtitle: 'Créez un compte pour cette entreprise.', action: '/erp/users', fields, submitLabel: 'Créer le compte', cancelHref: '/erp/users' });
}
