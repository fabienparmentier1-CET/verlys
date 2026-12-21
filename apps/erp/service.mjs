import { db, transaction, nextNumber, todayIso, addDaysIso } from '../../server/db.mjs';

const round = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const text = (value) => String(value ?? '').trim();

function required(value, label) {
  if (!text(value)) throw new Error(`${label} est obligatoire.`);
  return text(value);
}

function assertClient(companyId, clientId) {
  const client = db.prepare('SELECT id FROM clients WHERE id = ? AND company_id = ?').get(clientId, companyId);
  if (!client) throw new Error('Client introuvable dans cette entreprise.');
}

function assertProduct(companyId, productId) {
  const product = db.prepare('SELECT * FROM products WHERE id = ? AND company_id = ?').get(productId, companyId);
  if (!product) throw new Error('Produit introuvable dans cette entreprise.');
  return product;
}

export function listClients(companyId) {
  return db.prepare('SELECT * FROM clients WHERE company_id = ? ORDER BY name').all(companyId);
}

export function getClient(companyId, id) {
  return db.prepare('SELECT * FROM clients WHERE id = ? AND company_id = ?').get(id, companyId);
}

export function createClient(companyId, data) {
  const result = db.prepare(`
    INSERT INTO clients (company_id, name, email, phone, address, siret, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(companyId, required(data.name, 'Nom du client'), text(data.email), text(data.phone), text(data.address), text(data.siret), text(data.notes));
  return Number(result.lastInsertRowid);
}

export function updateClient(companyId, id, data) {
  assertClient(companyId, id);
  db.prepare(`
    UPDATE clients SET name = ?, email = ?, phone = ?, address = ?, siret = ?, notes = ?
    WHERE id = ? AND company_id = ?
  `).run(required(data.name, 'Nom du client'), text(data.email), text(data.phone), text(data.address), text(data.siret), text(data.notes), id, companyId);
}

export function listProducts(companyId) {
  return db.prepare('SELECT * FROM products WHERE company_id = ? ORDER BY name').all(companyId);
}

export function getProduct(companyId, id) {
  return db.prepare('SELECT * FROM products WHERE id = ? AND company_id = ?').get(id, companyId);
}

export function createProduct(companyId, data) {
  const result = db.prepare(`
    INSERT INTO products (company_id, name, sku, description, unit_price, stock, min_stock, unit, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    companyId,
    required(data.name, 'Nom du produit'),
    required(data.sku, 'Référence'),
    text(data.description),
    Number(data.unit_price || 0),
    Number(data.stock || 0),
    Number(data.min_stock || 0),
    text(data.unit) || 'unité',
    data.active === '0' ? 0 : 1
  );
  return Number(result.lastInsertRowid);
}

export function updateProduct(companyId, id, data) {
  assertProduct(companyId, id);
  db.prepare(`
    UPDATE products SET name = ?, sku = ?, description = ?, unit_price = ?, stock = ?, min_stock = ?, unit = ?, active = ?
    WHERE id = ? AND company_id = ?
  `).run(
    required(data.name, 'Nom du produit'), required(data.sku, 'Référence'), text(data.description),
    Number(data.unit_price || 0), Number(data.stock || 0), Number(data.min_stock || 0),
    text(data.unit) || 'unité', data.active === '0' ? 0 : 1, id, companyId
  );
}

export function listTariffs(companyId) {
  return db.prepare(`
    SELECT t.*, p.name AS product_name, p.sku FROM tariffs t
    JOIN products p ON p.id = t.product_id
    WHERE t.company_id = ? ORDER BY t.name
  `).all(companyId);
}

export function getTariff(companyId, id) {
  return db.prepare('SELECT * FROM tariffs WHERE id = ? AND company_id = ?').get(id, companyId);
}

export function createTariff(companyId, data) {
  assertProduct(companyId, data.product_id);
  const result = db.prepare(`
    INSERT INTO tariffs (company_id, product_id, name, price, active)
    VALUES (?, ?, ?, ?, ?)
  `).run(companyId, data.product_id, required(data.name, 'Nom du tarif'), Number(data.price || 0), data.active === '0' ? 0 : 1);
  return Number(result.lastInsertRowid);
}

export function updateTariff(companyId, id, data) {
  if (!getTariff(companyId, id)) throw new Error('Tarif introuvable.');
  assertProduct(companyId, data.product_id);
  db.prepare('UPDATE tariffs SET product_id = ?, name = ?, price = ?, active = ? WHERE id = ? AND company_id = ?')
    .run(data.product_id, required(data.name, 'Nom du tarif'), Number(data.price || 0), data.active === '0' ? 0 : 1, id, companyId);
}

function normalizeItems(companyId, items) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('Ajoutez au moins une ligne.');
  const normalized = items.map((item) => {
    if (!text(item.product_id)) return null;
    const product = assertProduct(companyId, item.product_id);
    const quantity = Number(item.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error(`Quantité invalide pour ${product.name}.`);
    const unitPrice = text(item.unit_price) === '' ? Number(product.unit_price) : Number(item.unit_price);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error(`Prix invalide pour ${product.name}.`);
    return {
      product_id: product.id,
      description: text(item.description) || product.name,
      quantity,
      unit_price: unitPrice
    };
  }).filter(Boolean);
  if (normalized.length === 0) throw new Error('Ajoutez au moins une ligne avec un produit.');
  return normalized;
}

function insertItems(table, foreignKey, documentId, items) {
  const statement = db.prepare(`INSERT INTO ${table} (${foreignKey}, product_id, description, quantity, unit_price) VALUES (?, ?, ?, ?, ?)`);
  for (const item of items) statement.run(documentId, item.product_id, item.description, item.quantity, item.unit_price);
}

export function getQuote(companyId, id) {
  const quote = db.prepare(`
    SELECT q.*, c.name AS client_name FROM quotes q JOIN clients c ON c.id = q.client_id
    WHERE q.id = ? AND q.company_id = ?
  `).get(id, companyId);
  if (!quote) return null;
  quote.items = db.prepare('SELECT * FROM quote_items WHERE quote_id = ?').all(id);
  return quote;
}

export function createQuote(companyId, data) {
  assertClient(companyId, data.client_id);
  const items = normalizeItems(companyId, data.items);
  return transaction(() => {
    const number = nextNumber(companyId, 'DEV', data.issue_date || todayIso());
    const result = db.prepare(`
      INSERT INTO quotes (company_id, client_id, number, status, issue_date, valid_until, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(companyId, data.client_id, number, data.status || 'draft', data.issue_date || todayIso(), data.valid_until || null, text(data.notes));
    const id = Number(result.lastInsertRowid);
    insertItems('quote_items', 'quote_id', id, items);
    return id;
  });
}

export function getOrder(companyId, id) {
  const order = db.prepare(`
    SELECT o.*, c.name AS client_name, q.number AS quote_number FROM orders o
    JOIN clients c ON c.id = o.client_id LEFT JOIN quotes q ON q.id = o.quote_id
    WHERE o.id = ? AND o.company_id = ?
  `).get(id, companyId);
  if (!order) return null;
  order.items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(id);
  return order;
}

export function createOrder(companyId, data) {
  assertClient(companyId, data.client_id);
  if (data.quote_id) {
    const quote = db.prepare('SELECT id FROM quotes WHERE id = ? AND company_id = ?').get(data.quote_id, companyId);
    if (!quote) throw new Error('Devis introuvable.');
  }
  const items = normalizeItems(companyId, data.items);
  return transaction(() => {
    const number = nextNumber(companyId, 'CMD', data.order_date || todayIso());
    const result = db.prepare(`
      INSERT INTO orders (company_id, client_id, quote_id, number, status, order_date, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(companyId, data.client_id, data.quote_id || null, number, data.status || 'draft', data.order_date || todayIso(), text(data.notes));
    const id = Number(result.lastInsertRowid);
    insertItems('order_items', 'order_id', id, items);
    return id;
  });
}

export function convertQuoteToOrder(companyId, quoteId) {
  const quote = getQuote(companyId, quoteId);
  if (!quote) throw new Error('Devis introuvable.');
  return transaction(() => {
    const orderId = createOrder(companyId, {
      client_id: quote.client_id,
      quote_id: quote.id,
      order_date: todayIso(),
      notes: quote.notes,
      items: quote.items
    });
    db.prepare("UPDATE quotes SET status = 'accepted' WHERE id = ? AND company_id = ?").run(quoteId, companyId);
    return orderId;
  });
}

export function updateOrderStatus(companyId, orderId, status) {
  const order = getOrder(companyId, orderId);
  if (!order) throw new Error('Commande introuvable.');
  const transitions = {
    draft: ['preparing', 'cancelled'],
    preparing: ['ready', 'cancelled'],
    ready: ['preparing', 'cancelled']
  };
  if (order.status === status) return;
  if (!transitions[order.status]?.includes(status)) throw new Error('Transition de statut non autorisée.');
  db.prepare('UPDATE orders SET status = ? WHERE id = ? AND company_id = ?').run(status, orderId, companyId);
}

export function getDeliveryNote(companyId, id) {
  const note = db.prepare(`
    SELECT d.*, o.number AS order_number, c.name AS client_name FROM delivery_notes d
    JOIN orders o ON o.id = d.order_id JOIN clients c ON c.id = o.client_id
    WHERE d.id = ? AND d.company_id = ?
  `).get(id, companyId);
  if (!note) return null;
  note.items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(note.order_id);
  return note;
}

export function createDeliveryNote(companyId, orderId) {
  const order = getOrder(companyId, orderId);
  if (!order) throw new Error('Commande introuvable.');
  if (['cancelled', 'delivered'].includes(order.status)) throw new Error('Cette commande ne peut pas être livrée.');
  const existing = db.prepare('SELECT id FROM delivery_notes WHERE order_id = ?').get(orderId);
  if (existing) throw new Error('Un bon de livraison existe déjà pour cette commande.');
  return transaction(() => {
    const number = nextNumber(companyId, 'BL', todayIso());
    const result = db.prepare(`
      INSERT INTO delivery_notes (company_id, order_id, number, status)
      VALUES (?, ?, ?, 'draft')
    `).run(companyId, orderId, number);
    return Number(result.lastInsertRowid);
  });
}

export function validateDeliveryNote(companyId, noteId) {
  return transaction(() => {
    const note = getDeliveryNote(companyId, noteId);
    if (!note) throw new Error('Bon de livraison introuvable.');
    if (note.status === 'validated') return;
    for (const item of note.items) {
      const product = assertProduct(companyId, item.product_id);
      if (Number(product.stock) < Number(item.quantity)) {
        throw new Error(`Stock insuffisant pour ${product.name} : ${product.stock} disponible.`);
      }
    }
    for (const item of note.items) {
      db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND company_id = ?').run(item.quantity, item.product_id, companyId);
      db.prepare(`INSERT INTO stock_movements (company_id, product_id, delta, reason, reference) VALUES (?, ?, ?, 'livraison', ?)`)
        .run(companyId, item.product_id, -item.quantity, note.number);
    }
    db.prepare("UPDATE delivery_notes SET status = 'validated', validated_at = CURRENT_TIMESTAMP WHERE id = ? AND company_id = ?").run(noteId, companyId);
    db.prepare("UPDATE orders SET status = 'delivered' WHERE id = ? AND company_id = ?").run(note.order_id, companyId);
  });
}

export function getInvoice(companyId, id) {
  const invoice = db.prepare(`
    SELECT i.*, c.name AS client_name, o.number AS order_number FROM invoices i
    JOIN clients c ON c.id = i.client_id JOIN orders o ON o.id = i.order_id
    WHERE i.id = ? AND i.company_id = ?
  `).get(id, companyId);
  if (!invoice) return null;
  invoice.items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(id);
  return invoice;
}

export function createInvoice(companyId, orderId) {
  const order = getOrder(companyId, orderId);
  if (!order) throw new Error('Commande introuvable.');
  if (order.status !== 'delivered') throw new Error('La commande doit être livrée avant la facturation.');
  const existing = db.prepare('SELECT id FROM invoices WHERE order_id = ?').get(orderId);
  if (existing) throw new Error('Une facture existe déjà pour cette commande.');
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  return transaction(() => {
    const totalHt = round(order.items.reduce((sum, item) => sum + item.quantity * item.unit_price, 0));
    const taxRate = Number(company.vat_rate || 20);
    const totalTva = round(totalHt * taxRate / 100);
    const totalTtc = round(totalHt + totalTva);
    const issueDate = todayIso();
    const number = nextNumber(companyId, 'FAC', issueDate);
    const result = db.prepare(`
      INSERT INTO invoices (company_id, order_id, client_id, number, issue_date, due_date, status, total_ht, total_tva, total_ttc)
      VALUES (?, ?, ?, ?, ?, ?, 'issued', ?, ?, ?)
    `).run(companyId, orderId, order.client_id, number, issueDate, addDaysIso(30, issueDate), totalHt, totalTva, totalTtc);
    const invoiceId = Number(result.lastInsertRowid);
    const statement = db.prepare(`
      INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, tax_rate, total_ht)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const item of order.items) {
      statement.run(invoiceId, item.description, item.quantity, item.unit_price, taxRate, round(item.quantity * item.unit_price));
    }
    return invoiceId;
  });
}

export function seedDemoData(companyId) {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM clients WHERE company_id = ?').get(companyId).count;
  if (existing > 0) return;

  const clientA = createClient(companyId, {
    name: 'Client démo — Atelier Dupont', email: 'contact@atelier-demo.fr', phone: '01 23 45 67 89',
    address: '12 rue des Examples, 75011 Paris', siret: '12345678901234', notes: 'Données fictives de démonstration.'
  });
  const clientB = createClient(companyId, {
    name: 'Client démo — Maison Lambert', email: 'bonjour@maison-demo.fr', address: '8 place du Village, 69002 Lyon'
  });
  const productA = createProduct(companyId, {
    name: 'Produit démo — Tabletter jade', sku: 'DEMO-JADE', description: 'Article fictif pour tester le stock.',
    unit_price: 49.9, stock: 20, min_stock: 5, unit: 'unité'
  });
  const productB = createProduct(companyId, {
    name: 'Produit démo — Carnet lys', sku: 'DEMO-LYS', unit_price: 12.5, stock: 10, min_stock: 2, unit: 'unité'
  });
  const productC = createProduct(companyId, {
    name: 'Produit démo — Stylo sovereign', sku: 'DEMO-STYLO', unit_price: 8, stock: 5, min_stock: 1, unit: 'unité'
  });
  for (const [product, name] of [[productA, 'Tarif démo standard'], [productB, 'Tarif démo standard'], [productC, 'Tarif démo standard']]) {
    const item = getProduct(companyId, product);
    createTariff(companyId, { product_id: product, name, price: item.unit_price, active: '1' });
  }

  const quoteId = createQuote(companyId, {
    client_id: clientA, issue_date: todayIso(), valid_until: addDaysIso(30), status: 'sent', notes: 'Devis fictif de démonstration.',
    items: [
      { product_id: productA, quantity: 2, unit_price: 49.9 },
      { product_id: productB, quantity: 1, unit_price: 12.5 }
    ]
  });
  const orderId = convertQuoteToOrder(companyId, quoteId);
  updateOrderStatus(companyId, orderId, 'preparing');
  updateOrderStatus(companyId, orderId, 'ready');
  const noteId = createDeliveryNote(companyId, orderId);
  validateDeliveryNote(companyId, noteId);
  createInvoice(companyId, orderId);

  createOrder(companyId, {
    client_id: clientB, order_date: todayIso(), status: 'draft', notes: 'Commande fictive en préparation.',
    items: [{ product_id: productC, quantity: 1, unit_price: 8 }]
  });
}
