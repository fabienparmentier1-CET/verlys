import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const inputFile = path.resolve(projectRoot, process.argv[2] || 'assets/scss/main.scss');
const outputFile = path.resolve(projectRoot, process.argv[3] || 'dist/main.css');
const loadedFiles = new Set();
const variables = new Map();
const mixins = new Map();

function fail(message) {
  throw new Error(message);
}

function resolvePartial(importer, request) {
  const base = path.resolve(path.dirname(importer), request);
  const parsed = path.parse(base);
  const names = parsed.ext === '.scss'
    ? [parsed.name, `_${parsed.name}`]
    : [`${parsed.name}.scss`, `_${parsed.name}.scss`];
  const candidates = names.map((name) => path.join(parsed.dir, name));
  const found = candidates.find((candidate) => existsSync(candidate));

  if (!found) {
    fail(`Partiel introuvable : ${request} (depuis ${importer})`);
  }

  return found;
}

async function inlineImports(file) {
  const absoluteFile = path.resolve(file);
  if (loadedFiles.has(absoluteFile)) return '';
  loadedFiles.add(absoluteFile);

  const source = await readFile(absoluteFile, 'utf8');
  const pattern = /@(?:use|import)\s+(['"])([^'"]+)\1(?:\s+as\s+\*)?\s*;/g;
  let result = '';
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(source))) {
    result += source.slice(lastIndex, match.index);
    const partial = resolvePartial(absoluteFile, match[2]);
    result += await inlineImports(partial);
    lastIndex = pattern.lastIndex;
  }

  return result + source.slice(lastIndex);
}

function stripLineComments(source) {
  return source.split('\n').map((line) => {
    let quote = null;

    for (let index = 0; index < line.length - 1; index += 1) {
      const char = line[index];
      if (quote) {
        if (char === quote && line[index - 1] !== '\\') quote = null;
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        continue;
      }
      if (char === '/' && line[index + 1] === '/' && (index === 0 || /[\s;{]/.test(line[index - 1]))) {
        return line.slice(0, index);
      }
    }

    return line;
  }).join('\n');
}

function extractVariables(source) {
  return source.replace(/^\s*\$([\w-]+)\s*:\s*([^;]+);/gm, (match, name, value) => {
    variables.set(name, value.trim());
    return '';
  });
}

function findMatchingBrace(source, openIndex) {
  let depth = 0;
  let quote = null;

  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === quote && source[index - 1] !== '\\') quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '{') depth += 1;
    if (char === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }

  fail('Accolade fermante introuvable dans un mixin.');
}

function extractMixins(source) {
  const pattern = /@mixin\s+([\w-]+)\s*\{/g;
  let result = '';
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(source))) {
    result += source.slice(lastIndex, match.index);
    const openIndex = pattern.lastIndex - 1;
    const closeIndex = findMatchingBrace(source, openIndex);
    mixins.set(match[1], source.slice(openIndex + 1, closeIndex));
    lastIndex = closeIndex + 1;
    pattern.lastIndex = lastIndex;
  }

  return result + source.slice(lastIndex);
}

function expandMixins(source) {
  let result = source;

  for (let pass = 0; pass < 20; pass += 1) {
    const next = result.replace(/@include\s+([\w-]+)\s*;/g, (match, name) => {
      if (!mixins.has(name)) fail(`Mixin inconnu : ${name}`);
      return mixins.get(name);
    });
    if (next === result) return next;
    result = next;
  }

  fail('Expansion des mixins trop profonde ou circulaire.');
}

function resolveVariables(source) {
  let result = source;

  for (let pass = 0; pass < 20; pass += 1) {
    const previous = result;
    result = result.replace(/#\{\$([\w-]+)\}/g, (match, name) => {
      if (!variables.has(name)) fail(`Variable inconnue dans l’interpolation : ${name}`);
      return variables.get(name);
    });
    result = result.replace(/\$([\w-]+)/g, (match, name) => {
      if (!variables.has(name)) fail(`Variable inconnue : ${name}`);
      return variables.get(name);
    });

    if (result === previous) {
      if (/\$[\w-]+|#\{\$/.test(result)) fail('Une variable n’a pas pu être résolue.');
      return result;
    }
  }

  fail('Résolution des variables trop profonde.');
}

function parseNodes(source) {
  let index = 0;

  function parseBlock(stopAtBrace) {
    const nodes = [];
    let buffer = '';
    let quote = null;
    let parentheses = 0;

    while (index < source.length) {
      const char = source[index];

      if (quote) {
        buffer += char;
        if (char === quote && source[index - 1] !== '\\') quote = null;
        index += 1;
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        buffer += char;
        index += 1;
        continue;
      }
      if (char === '(') parentheses += 1;
      if (char === ')') parentheses -= 1;

      if (parentheses === 0 && char === '{') {
        const header = buffer.trim();
        buffer = '';
        index += 1;
        const children = parseBlock(true);
        nodes.push({ type: header.startsWith('@') ? 'at' : 'rule', header, children });
        continue;
      }
      if (parentheses === 0 && char === ';') {
        const statement = buffer.trim();
        buffer = '';
        index += 1;
        if (statement) nodes.push({ type: 'declaration', text: statement });
        continue;
      }
      if (parentheses === 0 && char === '}' && stopAtBrace) {
        const statement = buffer.trim();
        buffer = '';
        index += 1;
        if (statement) nodes.push({ type: 'declaration', text: statement });
        return nodes;
      }

      buffer += char;
      index += 1;
    }

    const statement = buffer.trim();
    if (statement) nodes.push({ type: 'declaration', text: statement });
    return nodes;
  }

  return parseBlock(false);
}

function combineSelectors(parents, header) {
  const children = header.split(',').map((selector) => selector.trim()).filter(Boolean);
  if (!parents.length) return children;

  const combined = [];
  for (const parent of parents) {
    for (const child of children) {
      combined.push(child.includes('&') ? child.replaceAll('&', parent) : `${parent} ${child}`);
    }
  }
  return combined;
}

function flatten(nodes, parents = [], media = null, rules = []) {
  const declarations = nodes
    .filter((node) => node.type === 'declaration')
    .map((node) => node.text);

  if (parents.length && declarations.length) {
    rules.push({ selectors: parents, declarations, media });
  }

  for (const node of nodes) {
    if (node.type === 'declaration') continue;

    if (node.type === 'rule') {
      flatten(node.children, combineSelectors(parents, node.header), media, rules);
    } else if (node.header.startsWith('@media')) {
      const query = node.header.replace(/^@media\s*/, '').trim();
      const combinedMedia = media ? `${media} and ${query}` : query;
      flatten(node.children, parents, combinedMedia, rules);
    } else if (node.header.startsWith('@font-face')) {
      rules.push({
        atRule: node.header,
        declarations: node.children.filter((child) => child.type === 'declaration').map((child) => child.text),
        media
      });
    } else {
      fail(`At-rule non prise en charge : ${node.header}`);
    }
  }

  return rules;
}

function renderRule(rule, indent = '') {
  const selectors = rule.atRule || rule.selectors.join(', ');
  const declarations = rule.declarations
    .map((declaration) => `${declaration.replace(/\s+/g, ' ').trim()};`)
    .join(' ');
  if (rule.atRule || rule.declarations.length > 1) {
    return `${indent}${selectors} {\n${indent}  ${declarations} }`;
  }
  return `${indent}${selectors} { ${declarations} }`;
}

function render(rules) {
  const blocks = [];
  let index = 0;

  while (index < rules.length) {
    const media = rules[index].media;
    if (!media) {
      blocks.push(renderRule(rules[index]));
      index += 1;
      continue;
    }

    const group = [];
    while (index < rules.length && rules[index].media === media) {
      group.push(rules[index]);
      index += 1;
    }
    const content = group.map((rule) => renderRule(rule, '  ')).join('\n\n');
    blocks.push(`@media ${media} {\n${content}\n}`);
  }

  return `${blocks.join('\n\n')}\n`;
}

try {
  const imported = await inlineImports(inputFile);
  const withoutComments = stripLineComments(imported);
  const withoutVariables = extractVariables(withoutComments);
  const withoutMixins = extractMixins(withoutVariables);
  const expanded = expandMixins(withoutMixins);
  const resolved = resolveVariables(expanded);
  const rules = flatten(parseNodes(resolved));
  const css = render(rules);

  await mkdir(path.dirname(outputFile), { recursive: true });
  await writeFile(outputFile, css, 'utf8');
  console.log(`CSS généré : ${path.relative(projectRoot, outputFile)} (${rules.length} règles)`);
} catch (error) {
  console.error(`Compilation impossible : ${error.message}`);
  process.exitCode = 1;
}
