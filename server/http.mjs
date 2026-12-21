export function readBody(req, limit = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Requête trop volumineuse.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function decodeField(data) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return data.toString('latin1');
  }
}

function parseMultipart(body, contentType) {
  const boundary = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!boundary) throw new Error('Boundary multipart absente.');
  const marker = `--${boundary[1] || boundary[2]}`;
  const fields = new URLSearchParams();
  const files = {};
  const parts = body.toString('latin1').split(marker).slice(1, -1);

  for (let part of parts) {
    if (part.startsWith('\r\n')) part = part.slice(2);
    if (part.endsWith('\r\n')) part = part.slice(0, -2);
    const separator = part.indexOf('\r\n\r\n');
    if (separator < 0) continue;
    const headers = part.slice(0, separator);
    const content = part.slice(separator + 4);
    const name = headers.match(/name="([^"]+)"/i)?.[1];
    if (!name) continue;
    const filename = headers.match(/filename="([^"]*)"/i)?.[1];
    const contentType = headers.match(/Content-Type:\s*([^\r\n]+)/i)?.[1];
    const data = Buffer.from(content, 'latin1');
    if (filename) {
      files[name] = { filename, contentType, data };
    } else {
      fields.append(name, decodeField(data));
    }
  }
  return { fields, files };
}

export async function parseForm(req) {
  const body = await readBody(req);
  const contentType = String(req.headers['content-type'] || '');
  if (contentType.includes('multipart/form-data')) return parseMultipart(body, contentType);
  return { fields: new URLSearchParams(body.toString('utf8')), files: {} };
}

export function sendHtml(res, html, status = 200) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

export function sendText(res, text, status = 200, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType });
  res.end(text);
}

export function redirect(res, location) {
  res.writeHead(302, { Location: location });
  res.end();
}

export function methodNotAllowed(res) {
  sendText(res, 'Méthode non autorisée.', 405);
}
