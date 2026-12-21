export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function formatMoney(value) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(Number(value || 0));
}

export function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('fr-FR').format(new Date(`${String(value).slice(0, 10)}T12:00:00Z`));
}

export function statusLabel(status) {
  const labels = {
    draft: 'Brouillon', sent: 'Envoyé', accepted: 'Accepté', rejected: 'Refusé',
    preparing: 'En préparation', ready: 'Prêt', delivered: 'Livré', cancelled: 'Annulé',
    issued: 'Émise', paid: 'Payée', validated: 'Validé'
  };
  return labels[status] || status;
}

export function roleLabel(role) {
  const labels = {
    superadmin: 'Superadmin', admin: 'Admin entreprise', manager: 'Gestionnaire',
    sales: 'Commercial', accountant: 'Comptable', viewer: 'Lecture seule'
  };
  return labels[role] || role;
}

let brandMarkSequence = 0;

export function brandMark() {
  const gradientId = `verlys-gradient-${++brandMarkSequence}`;
  return `<svg class="brand__mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><defs><linearGradient id="${gradientId}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0" stop-color="#00a86b"></stop><stop offset="1" stop-color="#4cc9f0"></stop></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#${gradientId})"></rect><path d="M9 10h3.4l3.6 8 3.6-8H23l-5.6 12h-2.8z" fill="#fffdf4"></path><circle cx="25" cy="7" r="2" fill="#b4ec00"></circle></svg>`;
}

export function statusBadge(status) {
  return `<span class="status status--${escapeHtml(status)}">${escapeHtml(statusLabel(status))}</span>`;
}

export function pageHeader(title, subtitle = '', actions = '') {
  return `<div class="app-page-header"><div><h1>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div>${actions ? `<div class="app-page-actions">${actions}</div>` : ''}</div>`;
}

const erpLinks = [
  ['', 'Tableau de bord'], ['clients', 'Clients'], ['products', 'Produits'],
  ['tariffs', 'Tarifs'], ['quotes', 'Devis'], ['orders', 'Commandes'],
  ['invoices', 'Factures'], ['delivery-notes', 'Bons de livraison']
];

export function appLayout({ title, content, session, portal, active = '', list = false }) {
  const company = session?.company;
  const isSuperadmin = portal === 'superadmin';
  const brandName = isSuperadmin ? 'Verlys Superadmin' : (company?.name || 'Verlys ERP');
  const brandLogo = !isSuperadmin && company?.logo
    ? `<img class="app-company-logo" src="${escapeHtml(company.logo)}" alt="">`
    : brandMark();
  const links = isSuperadmin
    ? `<a class="${active === 'dashboard' ? 'is-active' : ''}" href="/superadmin">Entreprises</a>`
    : erpLinks.map(([path, label]) => `<a class="${active === path ? 'is-active' : ''}" href="/erp${path ? `/${path}` : ''}">${label}</a>`).join('');
  const userLinks = !isSuperadmin && (session?.user.role === 'admin' || session?.impersonator_id)
    ? `<a class="${active === 'users' ? 'is-active' : ''}" href="/erp/users">Utilisateurs</a>` : '';
  const impersonation = session?.impersonator_id
    ? `<div class="impersonation-banner"><span>Mode superadmin : ${escapeHtml(company?.name || '')} — ${escapeHtml(session.impersonator.email)}</span><form method="post" action="/erp/impersonation/stop"><button class="button button--ghost button--small" type="submit">Quitter ce mode</button></form></div>`
    : '';

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} — Verlys</title>
  <link rel="stylesheet" href="/dist/main.css">
  <link rel="stylesheet" href="/dist/apps.css">
</head>
<body class="app-body" style="--company-primary:${escapeHtml(company?.primary_color || '#00a86b')};--company-accent:${escapeHtml(company?.accent_color || '#b4ec00')};--company-gradient:linear-gradient(135deg, ${escapeHtml(company?.primary_color || '#00a86b')}, #4cc9f0)">
  <header class="app-header">
    <div class="app-header__inner">
      <button class="sidebar-toggle" type="button" data-sidebar-toggle aria-label="Ouvrir le menu">☰</button>
      <a class="brand" href="${isSuperadmin ? '/superadmin' : '/erp'}">${brandLogo}<span class="brand__name">${escapeHtml(brandName)}</span></a>
      <div class="app-user">
        <span>${escapeHtml(session?.user.name || '')}<small>${escapeHtml(roleLabel(session?.user.role || ''))}</small></span>
        <form method="post" action="/logout"><button class="button button--ghost button--small" type="submit">Déconnexion</button></form>
      </div>
    </div>
  </header>
  <div class="app-shell">
    <aside class="app-sidebar" data-sidebar>
      <span class="sidebar-heading">Navigation</span>
      <nav class="app-nav" aria-label="Navigation application">${links}${userLinks}</nav>
      <button class="button button--ghost button--small sidebar-close" type="button" data-sidebar-close>Fermer le menu</button>
    </aside>
    <button class="sidebar-overlay" type="button" data-sidebar-close aria-label="Fermer le menu"></button>
    <main class="app-main" data-modal-source data-list-page="${list ? 'true' : 'false'}">
      ${impersonation}
      ${content}
    </main>
  </div>
  <dialog class="app-modal" id="app-modal" aria-labelledby="app-modal-title">
    <div class="app-modal__header"><h2 id="app-modal-title" data-modal-title>Ressource</h2><button class="modal-close" type="button" data-modal-close aria-label="Fermer">×</button></div>
    <div class="app-modal__body" data-modal-body></div>
  </dialog>
  <script src="/assets/app.js"></script>
</body>
</html>`;
}

export function authLayout({ title, action, error = '', portal }) {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} — Verlys</title>
  <link rel="stylesheet" href="/dist/main.css">
  <link rel="stylesheet" href="/dist/apps.css">
</head>
<body class="auth-body">
  <main class="auth-card">
    <a class="brand auth-brand" href="/">${brandMark()}<span class="brand__name">Verlys</span></a>
    <span class="eyebrow">${portal === 'superadmin' ? 'Administration Verlys' : 'Espace entreprise'}</span>
    <h1>${escapeHtml(title)}</h1>
    <p>Connectez-vous pour accéder à votre espace sécurisé.</p>
    ${error ? `<div class="form-error" role="alert">${escapeHtml(error)}</div>` : ''}
    <form method="post" action="${escapeHtml(action)}" class="stack-form">
      <label>Email<input type="email" name="email" autocomplete="username" required></label>
      <label>Mot de passe<input type="password" name="password" autocomplete="current-password" required></label>
      <button class="button button--primary" type="submit">Se connecter</button>
    </form>
    <a class="auth-back" href="/">← Retour au site Verlys</a>
  </main>
</body>
</html>`;
}

export function field(label, name, value = '', options = {}) {
  const { type = 'text', required = false, placeholder = '', textarea = false } = options;
  const input = textarea
    ? `<textarea name="${escapeHtml(name)}" rows="3" placeholder="${escapeHtml(placeholder)}">${escapeHtml(value)}</textarea>`
    : `<input type="${escapeHtml(type)}" name="${escapeHtml(name)}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" ${required ? 'required' : ''}>`;
  return `<label>${escapeHtml(label)}${input}</label>`;
}

export function selectField(label, name, options, selected = '', required = false) {
  const choices = options.map((option) => {
    const value = typeof option === 'object' ? option.value : option;
    const labelText = typeof option === 'object' ? option.label : option;
    return `<option value="${escapeHtml(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${escapeHtml(labelText)}</option>`;
  }).join('');
  return `<label>${escapeHtml(label)}<select name="${escapeHtml(name)}" ${required ? 'required' : ''}><option value="">—</option>${choices}</select></label>`;
}
