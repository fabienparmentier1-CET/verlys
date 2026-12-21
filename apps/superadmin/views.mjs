import { appLayout, authLayout, escapeHtml, field, formatDate, pageHeader, roleLabel, selectField } from '../../server/ui.mjs';

export function loginPage(error = '') {
  return authLayout({ title: 'Connexion superadmin', action: '/superadmin/connexion', error, portal: 'superadmin' });
}

export function dashboardPage(session, companies, stats, audits) {
  const rows = companies.map((company) => `
    <tr>
      <td><strong>${escapeHtml(company.name)}</strong><small>${escapeHtml(company.slug)}</small></td>
      <td>${escapeHtml(company.siret || '—')}</td>
      <td>${company.user_count || 0}</td>
      <td><span class="status ${company.active ? 'status--validated' : 'status--cancelled'}">${company.active ? 'Active' : 'Inactive'}</span></td>
      <td class="table-actions">
        <a class="button button--ghost button--small" href="/superadmin/companies/${company.id}">Gérer</a>
        <form method="post" action="/superadmin/companies/${company.id}/impersonate"><button class="button button--primary button--small" type="submit">Ouvrir l’ERP</button></form>
      </td>
    </tr>`).join('');
  const content = `
    ${pageHeader('Superadministration Verlys', 'Gérez les entreprises clientes et leurs accès.', `<a class="button button--primary" href="/superadmin/companies/new">＋ Nouvelle entreprise</a>`)}
    <section class="stats-grid">
      <article class="stat-card"><span>Entreprises</span><strong>${stats.companies}</strong></article>
      <article class="stat-card"><span>Utilisateurs</span><strong>${stats.users}</strong></article>
      <article class="stat-card"><span>Entreprises actives</span><strong>${stats.active}</strong></article>
    </section>
    <section class="app-panel">
      <div class="panel-heading"><h2>Entreprises clientes</h2><span>${companies.length} entreprise(s)</span></div>
      <div class="table-wrap"><table><thead><tr><th>Entreprise</th><th>SIRET</th><th>Comptes</th><th>État</th><th>Actions</th></tr></thead><tbody>${rows || '<tr><td colspan="5">Aucune entreprise pour le moment.</td></tr>'}</tbody></table></div>
    </section>
    <section class="app-panel">
      <div class="panel-heading"><h2>Activité récente</h2></div>
      <ul class="audit-list">${audits.map((audit) => `<li><strong>${escapeHtml(audit.action)}</strong><span>${escapeHtml(audit.target || '')} · ${escapeHtml(audit.created_at)}</span></li>`).join('') || '<li>Aucune activité enregistrée.</li>'}</ul>
    </section>`;
  return appLayout({ title: 'Superadministration', content, session, portal: 'superadmin', active: 'dashboard', list: true });
}

export function companyFormPage(session, company = null) {
  const editing = Boolean(company);
  const action = editing ? `/superadmin/companies/${company.id}` : '/superadmin/companies';
  const adminFields = editing ? '' : `
    <section class="app-panel"><div class="panel-heading"><h2>Administrateur initial</h2></div>
      <div class="form-grid">
        ${field('Nom complet', 'admin_name', '', { required: true })}
        ${field('Email administrateur', 'admin_email', '', { type: 'email', required: true })}
        ${field('Mot de passe initial', 'admin_password', '1234', { type: 'password', required: true })}
      </div>
      <p class="form-help">Cet administrateur pourra ensuite créer les autres comptes de son entreprise.</p>
    </section>`;
  const content = `
    ${pageHeader(editing ? `Modifier ${company.name}` : 'Nouvelle entreprise', 'Les informations seront appliquées à l’ERP de l’entreprise.')}
    <form method="post" action="${action}" enctype="multipart/form-data" class="stack-form">
      <section class="app-panel"><div class="panel-heading"><h2>Identité et contact</h2></div>
        <div class="form-grid">
          ${field('Nom / libellé', 'name', company?.name || '', { required: true })}
          ${field('SIRET', 'siret', company?.siret || '', { placeholder: '14 chiffres' })}
          ${field('Email', 'email', company?.email || '', { type: 'email' })}
          ${field('Téléphone', 'phone', company?.phone || '')}
          ${field('Adresse', 'address', company?.address || '', { textarea: true })}
          ${field('N° TVA', 'vat_number', company?.vat_number || '')}
          ${field('TVA (%)', 'vat_rate', company?.vat_rate ?? 20, { type: 'number' })}
        </div>
      </section>
      <section class="app-panel"><div class="panel-heading"><h2>Logo et couleurs</h2></div>
        <div class="form-grid">
          <label>Logo${company?.logo ? `<img class="form-logo-preview" src="${escapeHtml(company.logo)}" alt="Logo actuel">` : ''}<input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></label>
          ${field('Couleur principale', 'primary_color', company?.primary_color || '#00a86b', { type: 'color' })}
          ${field('Couleur d’accent', 'accent_color', company?.accent_color || '#b4ec00', { type: 'color' })}
        </div>
        <p class="form-help">Formats acceptés : PNG, JPG, WebP. Les couleurs seront appliquées à l’ERP.</p>
      </section>
      ${adminFields}
      <div class="form-actions"><button class="button button--primary" type="submit">${editing ? 'Enregistrer les modifications' : 'Créer l’entreprise'}</button><a class="button button--ghost" href="/superadmin">Annuler</a></div>
    </form>`;
  return appLayout({ title: editing ? 'Modifier une entreprise' : 'Nouvelle entreprise', content, session, portal: 'superadmin' });
}

export function companyDetailPage(session, company, users, audits) {
  const userRows = users.map((user) => `
    <tr><td><strong>${escapeHtml(user.name)}</strong><small>${escapeHtml(user.email)}</small></td><td>${escapeHtml(roleLabel(user.role))}</td><td>${user.active ? 'Active' : 'Désactivé'}</td>
      <td><form method="post" action="/superadmin/users/${user.id}/toggle"><button class="button button--ghost button--small" type="submit">${user.active ? 'Désactiver' : 'Activer'}</button></form></td></tr>`).join('');
  const content = `
    ${pageHeader(company.name, company.slug, `<a class="button button--ghost" href="/superadmin/companies/${company.id}/edit">Modifier</a><form method="post" action="/superadmin/companies/${company.id}/impersonate"><button class="button button--primary" type="submit">Ouvrir l’ERP</button></form>`)}
    <section class="company-summary app-panel">
      ${company.logo ? `<img class="company-logo" src="${escapeHtml(company.logo)}" alt="Logo ${escapeHtml(company.name)}">` : ''}
      <dl><div><dt>SIRET</dt><dd>${escapeHtml(company.siret || '—')}</dd></div><div><dt>Contact</dt><dd>${escapeHtml(company.email || '—')} · ${escapeHtml(company.phone || '—')}</dd></div><div><dt>Adresse</dt><dd>${escapeHtml(company.address || '—')}</dd></div><div><dt>TVA</dt><dd>${escapeHtml(company.vat_number || '—')} · ${escapeHtml(company.vat_rate)} %</dd></div></dl>
    </section>
    <section class="app-panel"><div class="panel-heading"><h2>Comptes utilisateurs</h2><span>${users.length} compte(s)</span></div>
      <div class="table-wrap"><table><thead><tr><th>Utilisateur</th><th>Rôle</th><th>État</th><th>Action</th></tr></thead><tbody>${userRows || '<tr><td colspan="4">Aucun compte.</td></tr>'}</tbody></table></div>
    </section>
    <section class="app-panel"><div class="panel-heading"><h2>Créer un compte</h2></div>
      <form method="post" action="/superadmin/companies/${company.id}/users" class="form-grid">
        ${field('Nom complet', 'name', '', { required: true })}
        ${field('Email', 'email', '', { type: 'email', required: true })}
        ${field('Mot de passe initial', 'password', '1234', { type: 'password', required: true })}
        ${selectField('Rôle', 'role', [{ value: 'admin', label: 'Admin entreprise' }, { value: 'manager', label: 'Gestionnaire' }, { value: 'sales', label: 'Commercial' }, { value: 'accountant', label: 'Comptable' }, { value: 'viewer', label: 'Lecture seule' }], 'manager', true)}
        <div class="form-actions"><button class="button button--primary" type="submit">Créer le compte</button></div>
      </form>
    </section>
    <section class="app-panel"><div class="panel-heading"><h2>Traçabilité</h2></div><ul class="audit-list">${audits.map((audit) => `<li><strong>${escapeHtml(audit.action)}</strong><span>${escapeHtml(audit.target || '')} · ${escapeHtml(audit.created_at)}</span></li>`).join('') || '<li>Aucune activité.</li>'}</ul></section>`;
  return appLayout({ title: company.name, content, session, portal: 'superadmin' });
}
