// מציג את כל הטקסטים בעברית בקוד שעוד אין להם תרגום (לפי src/locales/en.json).
// שימוש: node scripts/i18n-missing.js   (מתוך התיקייה barber-app)
// עובדים קודם בעברית; כשהשינוי סופי — מריצים את זה ומתרגמים את מה שחסר לכל השפות.
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const HEB = /[֐-׿]/;
// מתורגמים בדרך אחרת (תאריכים — מילה מילה) או לא מתרגמים בכוונה
const IGNORE = [/^\d+ \S+ \d{4}$/, /^\{0\} ב\{1\}$/];
const SKIP = ['assistant.ts', 'importParse.ts', '.test.', '/locales/', 'i18n'];
const keys = new Map();
function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p, out); else if (/\.tsx?$/.test(p)) out.push(p);
  }
  return out;
}
function tplKey(node) { let s = node.head.text; node.templateSpans.forEach((sp, i) => { s += `{${i}}` + sp.literal.text; }); return s; }
const add = (k, f) => { k = k.trim().replace(/[ \t]+/g, ' '); if (HEB.test(k) && !/^#.*#$/.test(k) && !IGNORE.some((r) => r.test(k))) { if (!keys.has(k)) keys.set(k, new Set()); keys.get(k).add(f); } };
for (const f of walk(path.join(ROOT, 'src'))) {
  if (SKIP.some((s) => f.split(path.sep).join('/').includes(s))) continue;
  const sf = ts.createSourceFile(f, fs.readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const rel = path.relative(ROOT, f);
  (function v(n) {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n.text, rel);
    else if (ts.isTemplateExpression(n)) add(tplKey(n), rel);
    else if (ts.isJsxText(n)) add(n.text.replace(/\s+/g, ' '), rel);
    ts.forEachChild(n, v);
  })(sf);
}
const langs = ['en', 'ar', 'ru', 'fr'];
const dicts = Object.fromEntries(langs.map((l) => [l, JSON.parse(fs.readFileSync(path.join(ROOT, 'src/locales', l + '.json'), 'utf8'))]));
const missing = [...keys.keys()].sort().filter((k) => langs.some((l) => !(k in dicts[l])));
for (const k of missing) console.log(JSON.stringify(k), '←', [...keys.get(k)].join(', '));
console.log(`\n${missing.length} טקסטים בלי תרגום מתוך ${keys.size}`);
