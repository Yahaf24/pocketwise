import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// The app files are ES modules in a CommonJS package, so load a copy as .mjs.
const dir = mkdtempSync(join(tmpdir(), 'pw-i18n-'));
writeFileSync(join(dir, 'i18n.mjs'), readFileSync('src/i18n.js'));
const { STRINGS, DAYS, translate } = await import(pathToFileURL(join(dir, 'i18n.mjs')));

const files = ['App.js', 'src/ui.js', 'src/api.js', 'src/Celebration.js', ...readdirSync('src/screens').map((f) => 'src/screens/' + f)];
const hebrew = /[\u0590-\u05FF]/;

test('every Hebrew text used by the app has Arabic and English', () => {
  const missing = new Set();
  for (const f of files) {
    if (f.endsWith('Language.js')) continue;
    for (const m of readFileSync(f, 'utf8').matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) {
      if (hebrew.test(m[1]) && !STRINGS[m[1]]) missing.add(f + ': ' + m[1]);
    }
  }
  assert.deepStrictEqual([...missing], []);
});

test('no Hebrew is written directly into the screens', () => {
  for (const f of files.filter((x) => !x.endsWith('Language.js'))) {
    const code = readFileSync(f, 'utf8').replace(/'(?:[^'\\\n]|\\.)*'/g, "''").replace(/\/\/.*$/gm, '');
    assert.ok(!hebrew.test(code), f);
  }
});

test('placeholders match in every language and get filled', () => {
  const names = (x) => (x.match(/\{\w+\}/g) || []).sort().join();
  for (const [he, [ar, en]] of Object.entries(STRINGS)) {
    assert.strictEqual(names(ar), names(he), he);
    assert.strictEqual(names(en), names(he), he);
  }
  assert.strictEqual(translate('en', 'נשארו {sum}', { sum: '₪5' }), '₪5 left');
  assert.strictEqual(translate('he', 'אוכל'), 'אוכל');
  assert.strictEqual(translate('en', 'constructor'), 'constructor');
  assert.strictEqual(DAYS.ar.length, 7);
});
