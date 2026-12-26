import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const native = createRequire(import.meta.url), module = { exports: {} };
const source = ts.transpileModule(readFileSync(new URL('../app/panel/account-shell.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
new Function('require', 'module', 'exports', source)(name => name.startsWith('./') ? { LogoutButton: () => null, AdminLink: () => null } : native(name), module, module.exports);
const html = renderToStaticMarkup(module.exports.AccountShell({ active: '/panel/local-ai', children: null }));
assert.match(html, /href="\/panel\/local-ai" aria-current="page"[^>]*>Komputer AI<\/a>/);
assert.equal((html.match(/href="\/panel\/local-ai"/g) || []).length, 1);
assert.ok(html.indexOf('href="/panel/autoresponder"') < html.indexOf('href="/panel/local-ai"'));
assert.ok(html.indexOf('href="/panel/local-ai"') < html.indexOf('href="/panel/billing"'));
console.log('Account menu: one Komputer AI link below Autoresponder, correct target and active state.');
