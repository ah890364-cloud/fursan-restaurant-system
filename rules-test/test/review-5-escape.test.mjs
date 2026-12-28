/* بند ٥: مفيش بيانات بتتكتب في HTML من غير esc */
import assert from 'assert';
import { readFileSync } from 'fs';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

function extractFn(name) {
  const start = html.indexOf('function ' + name + '(');
  assert(start >= 0, 'مش لاقي ' + name);
  let depth = 0;
  for (let j = html.indexOf('{', start); j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}') { depth--; if (!depth) return html.slice(start, j + 1); }
  }
  throw new Error('قوسين مش مقفولين');
}

describe('٥) تنظيف البيانات قبل HTML', () => {
  it("esc بتنضف ' والباك-تيك والوسوم", () => {
    const esc = new Function(extractFn('esc') + '\nreturn esc;')();
    assert.strictEqual(esc("<b>'x'</b>"), '&lt;b&gt;&#39;x&#39;&lt;/b&gt;');
    assert.strictEqual(esc('a`b'), 'a&#96;b');
    assert.strictEqual(esc('"&"'), '&quot;&amp;&quot;');
    assert.strictEqual(esc(null), '');
  });

  it('مفيش ${o.code} / ${o.type} / ${i.qty} خام جوه HTML', () => {
    const bad = [];
    html.split('\n').forEach((line, ix) => {
      if (/money\(|const lines|فاتورة \$\{db\.settings/.test(line)) return; // نصوص بتتطبع، مش HTML
      for (const m of line.matchAll(/\$\{(o\.code|o\.type|i\.qty|it\.qty|line\.qty|a\.code|inv\.code)\}/g)) {
        bad.push((ix + 1) + ': ' + m[0]);
      }
    });
    assert.deepStrictEqual(bad, [], 'لسه فيه: ' + bad.join(' | '));
  });
});
