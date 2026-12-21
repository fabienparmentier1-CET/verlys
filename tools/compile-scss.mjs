#!/usr/bin/env node
// Compilateur SCSS maison, sans dépendance.
// Gère : @use/@import de partiels (fallback _name.scss), commentaires //,
// variables $ + interpolation #{$var}, mixins sans arguments (@mixin/@include),
// imbrication avec &, et & @media relevés hors de la règle avec le sélecteur
// parent re-déclaré à l'intérieur du bloc média.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const entry = join(root, "assets", "scss", "main.scss");
const output = join(root, "dist", "main.css");

const variables = new Map();
const mixins = new Map();

function resolvePartial(spec, fromDir) {
  const base = resolve(fromDir, spec);
  const dir = dirname(base);
  const name = basename(base);
  const candidates = [base, `${base}.scss`, join(dir, `_${name}.scss`), join(dir, `_${name}`)];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  throw new Error(`Partiel introuvable : "${spec}" (depuis ${fromDir})`);
}

function loadSource(file) {
  let src = readFileSync(file, "utf8");
  src = src.replace(/\/\/[^\n]*/g, "");
  src = src.replace(/@(use|import)\s+["']([^"']+)["'][^;]*;/g, (_, _keyword, spec) => {
    const partial = resolvePartial(spec, dirname(file));
    return loadSource(partial);
  });
  return src;
}

function extractVariables(src) {
  return src.replace(/\$([\w-]+)\s*:\s*([^;{}]+);/g, (_, name, value) => {
    variables.set(name, value.trim());
    return "";
  });
}

function interpolate(src) {
  return src.replace(/#\{\$([\w-]+)\}/g, (_, name) => {
    if (!variables.has(name)) throw new Error(`Variable inconnue : $${name}`);
    return variables.get(name);
  });
}

function substituteVariables(src) {
  return src.replace(/\$([\w-]+)/g, (_, name) => {
    if (!variables.has(name)) throw new Error(`Variable inconnue : $${name}`);
    return variables.get(name);
  });
}

function extractMixins(src) {
  let out = "";
  let rest = src;
  let idx;
  while ((idx = rest.indexOf("@mixin")) !== -1) {
    const open = rest.indexOf("{", idx);
    if (open === -1) throw new Error("@mixin sans bloc : " + rest.slice(idx, idx + 40));
    const name = rest.slice(idx + "@mixin".length, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < rest.length && depth > 0) {
      if (rest[j] === "{") depth++;
      else if (rest[j] === "}") depth--;
      j++;
    }
    if (depth !== 0) throw new Error(`Accolade fermante manquante pour @mixin ${name}`);
    mixins.set(name, rest.slice(open + 1, j - 1));
    out += rest.slice(0, idx);
    rest = rest.slice(j);
  }
  return out + rest;
}

function expandIncludes(src) {
  return src.replace(/@include\s+([\w-]+)\s*;/g, (_, name) => {
    if (!mixins.has(name)) throw new Error(`Mixin inconnu : ${name}`);
    return mixins.get(name);
  });
}

function flushDecl(stack, buffer) {
  const text = buffer.trim();
  if (text) stack[stack.length - 1].children.push({ type: "decl", text });
}

function parseNodes(src) {
  const rootNode = { type: "root", children: [] };
  const stack = [rootNode];
  let buffer = "";
  for (const ch of src) {
    if (ch === "{") {
      const node = { type: "rule", selector: buffer.trim(), children: [] };
      stack[stack.length - 1].children.push(node);
      stack.push(node);
      buffer = "";
    } else if (ch === "}") {
      flushDecl(stack, buffer);
      stack.pop();
      buffer = "";
    } else if (ch === ";") {
      flushDecl(stack, buffer);
      buffer = "";
    } else {
      buffer += ch;
    }
  }
  flushDecl(stack, buffer);
  return rootNode.children;
}

function combine(parents, child) {
  const childParts = child.split(",").map((s) => s.trim()).filter(Boolean);
  const result = [];
  for (const parent of parents.length ? parents : [""]) {
    for (const part of childParts) {
      if (part.includes("&")) result.push(part.replace(/&/g, parent));
      else result.push(parent ? `${parent} ${part}` : part);
    }
  }
  return result;
}

function processRule(node, parents, out) {
  const sels = combine(parents, node.selector);
  const decls = [];
  const children = [];
  const medias = [];
  for (const child of node.children) {
    if (child.type === "decl") decls.push(child.text);
    else if (/^&?\s*@media/.test(child.selector)) medias.push(child);
    else children.push(child);
  }
  if (decls.length) out.push({ kind: "rule", selector: sels.join(", "), decls });
  for (const child of children) processRule(child, sels, out);
  for (const media of medias) {
    const condition = media.selector.replace(/^&?\s*@media\s*/, "").trim();
    const inner = [];
    processRule({ type: "rule", selector: sels.join(", "), children: media.children }, [], inner);
    out.push({ kind: "media", condition, rules: inner });
  }
}

function render(items, indent) {
  const blocks = [];
  for (const item of items) {
    if (item.kind === "rule") {
      const body = item.decls.map((d) => `${indent}  ${d};`).join("\n");
      blocks.push(`${indent}${item.selector} {\n${body}\n${indent}}`);
    } else {
      const inner = render(item.rules, indent + "  ");
      blocks.push(`${indent}@media ${item.condition} {\n${inner}\n${indent}}`);
    }
  }
  return blocks.join("\n\n");
}

function main() {
  let src = loadSource(entry);
  src = extractVariables(src);
  src = interpolate(src);
  src = substituteVariables(src);
  src = extractMixins(src);
  src = expandIncludes(src);
  const nodes = parseNodes(src);
  const out = [];
  for (const node of nodes) {
    if (node.type !== "rule") continue;
    if (/^@media/.test(node.selector)) {
      const inner = [];
      for (const child of node.children) {
        if (child.type === "rule") processRule(child, [], inner);
      }
      out.push({ kind: "media", condition: node.selector.replace(/^@media\s*/, "").trim(), rules: inner });
    } else {
      processRule(node, [], out);
    }
  }
  const css = render(out, "") + "\n";
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, css);
  const lines = css.trimEnd().split("\n").length;
  console.log(`dist/main.css généré : ${lines} lignes, ${variables.size} variables, ${mixins.size} mixins`);
}

main();
