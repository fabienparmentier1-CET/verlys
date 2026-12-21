function clearItemRow(row) {
  row.querySelectorAll('input').forEach((input) => { input.value = ''; });
  const select = row.querySelector('select');
  if (select) select.selectedIndex = 0;
}

document.querySelectorAll('[data-add-item]').forEach((button) => {
  button.addEventListener('click', () => {
    const editor = document.getElementById('items-editor');
    const row = editor.querySelector('.item-row');
    if (!row) return;
    const clone = row.cloneNode(true);
    clearItemRow(clone);
    editor.appendChild(clone);
  });
});

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove-item]');
  if (!button) return;
  const row = button.closest('.item-row');
  const editor = document.getElementById('items-editor');
  if (editor.querySelectorAll('.item-row').length > 1) row.remove();
  else clearItemRow(row);
});

document.addEventListener('change', (event) => {
  const select = event.target.closest('[data-product-select]');
  if (!select) return;
  const row = select.closest('.item-row');
  const option = select.selectedOptions[0];
  const price = row.querySelector('[name="unit_price"]');
  if (option?.dataset.price && price) price.value = option.dataset.price;
});

const sidebar = document.querySelector('[data-sidebar]');
function closeSidebar() {
  sidebar?.classList.remove('is-open');
  document.body.classList.remove('sidebar-open');
}
document.querySelector('[data-sidebar-toggle]')?.addEventListener('click', () => {
  sidebar?.classList.toggle('is-open');
  document.body.classList.toggle('sidebar-open', sidebar?.classList.contains('is-open'));
});
document.querySelectorAll('[data-sidebar-close]').forEach((button) => button.addEventListener('click', closeSidebar));
document.querySelectorAll('.app-sidebar a').forEach((link) => link.addEventListener('click', closeSidebar));

const modal = document.getElementById('app-modal');
const modalBody = modal?.querySelector('[data-modal-body]');
const modalTitle = modal?.querySelector('[data-modal-title]');
let modalRequest = 0;

function isUnitResource(url) {
  const path = new URL(url, window.location.origin).pathname;
  return /^\/erp\/(clients|products|tariffs)\/(new|\d+\/edit)$/.test(path)
    || /^\/erp\/(quotes|orders)\/(new|\d+)$/.test(path)
    || /^\/erp\/delivery-notes\/\d+$/.test(path)
    || /^\/erp\/invoices\/\d+$/.test(path)
    || /^\/erp\/users\/new$/.test(path)
    || /^\/superadmin\/companies\/(new|\d+(\/edit)?)$/.test(path);
}

function parsePage(html) {
  const documentPage = new DOMParser().parseFromString(html, 'text/html');
  return { documentPage, source: documentPage.querySelector('[data-modal-source]') };
}

function showModalContent(response, html) {
  const { documentPage, source } = parsePage(html);
  if (!source || !modal || !modalBody) {
    window.location.href = response.url;
    return false;
  }
  modalBody.innerHTML = source.innerHTML;
  modalTitle.textContent = source.querySelector('h1')?.textContent || documentPage.title || 'Ressource';
  if (!modal.open) modal.showModal();
  modalBody.querySelector('input:not([type="hidden"]), select, textarea')?.focus();
  return true;
}

async function openModal(url) {
  if (!modal) { window.location.href = url; return; }
  const request = ++modalRequest;
  modalTitle.textContent = 'Chargement…';
  modalBody.innerHTML = '<p class="modal-loading">Chargement de la ressource…</p>';
  if (!modal.open) modal.showModal();
  try {
    const response = await fetch(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    const html = await response.text();
    if (request === modalRequest) showModalContent(response, html);
  } catch {
    if (request === modalRequest) window.location.href = url;
  }
}

function closeModal() {
  modalRequest += 1;
  modal?.close();
  if (modalBody) modalBody.innerHTML = '';
}

document.addEventListener('click', (event) => {
  if (event.target.closest('[data-modal-close]')) {
    event.preventDefault();
    closeModal();
    return;
  }
  if (event.target === modal) {
    closeModal();
    return;
  }
  const link = event.target.closest('a[href]');
  if (!link || link.hasAttribute('data-no-modal') || link.target === '_blank' || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!isUnitResource(link.href)) return;
  event.preventDefault();
  openModal(link.href);
});

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('#app-modal form');
  if (!form) return;
  event.preventDefault();
  const request = ++modalRequest;
  const submitButton = form.querySelector('[type="submit"]');
  if (submitButton) submitButton.disabled = true;
  const method = (form.method || 'GET').toUpperCase();
  const options = { method, headers: { 'X-Requested-With': 'XMLHttpRequest' } };
  if (method !== 'GET') options.body = new FormData(form);

  try {
    const response = await fetch(form.action, options);
    const html = await response.text();
    if (request !== modalRequest) return;
    const { source } = parsePage(html);
    if (!source) { window.location.href = response.url; return; }
    if (source.dataset.listPage === 'true') {
      closeModal();
      window.location.href = response.url;
      return;
    }
    showModalContent(response, html);
  } catch {
    if (request === modalRequest && modalBody) modalBody.insertAdjacentHTML('afterbegin', '<div class="form-error">La requête a échoué. Réessayez.</div>');
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
});

modal?.addEventListener('close', () => {
  if (modalBody) modalBody.innerHTML = '';
});
