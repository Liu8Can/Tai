// Tests of the text templates (rust/app/src/i18n/core.ts) and of the modules that need the page's surroundings.
//   node --test rust/scripts/i18n.test.mjs

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openUi } from './i18n-host.mjs';

let ui;
let core;
let i18n;
before(async () => {
  ui = await openUi();
  core = await ui.load('i18n/core.ts');
  i18n = await ui.load('i18n/index.ts');
});
after(() => ui?.close());

test('placeholders', () => {
  assert.equal(core.fill('{a} {b} {c}', { a: 1, b: 'x{a}' }), '1 x{a} {c}');
  assert.equal(core.fill('**{d}** on [[{n}]]', { d: '1h', n: 'a**b]]c' }), '**1h** on [[abc]]');
  assert.equal(core.fill('no marks: {n}', { n: 'a**b' }), 'no marks: a**b');
});

test('marks', () => {
  assert.deepEqual(core.parts('**1h** on [[abc]] ((x))'), [{ t: '1h', c: 'b' }, { t: ' on ', c: '' }, { t: 'abc', c: 'nm' }, { t: ' ((x))', c: '' }]);
  assert.equal(core.html('{d} ((· {name}))', { d: '3h', name: 'Foo (x86)' }), '3h <span class="m">· Foo (x86)</span>');
  assert.equal(core.html('**{n}** days((of {m}))', { n: 3, m: 7 }), '<b>3</b> days<span class="m">of 7</span>');
  assert.equal(core.html('[[{n}]] & more', { n: '<b>x</b>' }), '<span class="nm">&lt;b&gt;x&lt;/b&gt;</span> &amp; more');
});

test('capital first letter', () => {
  assert.equal(core.cap('**over** x'), '**Over** x');
  assert.equal(core.cap('[[iTunes]] x'), '[[iTunes]] x');
  assert.equal(core.cap('about 3h'), 'About 3h');
  assert.equal(core.cap('3h more'), '3h more');
});

test('test language keeps placeholders and marks', () => {
  const s = core.pseudo('**{n}** hours of [[{name}]]');
  assert.match(s, /^\*\*\{n\}\*\* höürs öf \[\[\{name\}\]\]~+$/);
  assert.equal(core.pseudo('{a}'), '{a}');
});

test('languages', async () => {
  const { t, tn, setLang, lang } = i18n;
  assert.equal(t('err.nameTaken'), '分类名称已存在');
  assert.equal(tn('rs.remind.body', 1), '你设的提醒是每天 1 分钟');
  await setLang('en');
  assert.equal(document.documentElement.lang, 'en');
  assert.equal(t('dur.hm', { h: 1, m: 2 }), '1h 2m');
  assert.equal(tn('rs.remind.body', 1), 'Your reminder: 1 minute a day');
  assert.equal(tn('rs.remind.body', 1234, { n: '1,234' }), 'Your reminder: 1,234 minutes a day');
  await setLang('nope');
  assert.equal(lang.value, 'en', 'an unknown language changes nothing');
  await Promise.all([setLang('en'), setLang('zh-CN')]);
  assert.equal(lang.value, 'zh-CN', 'the last call wins');
  await setLang('qps');
  assert.match(t('err.busy'), /~$/);
  await setLang('zh-CN');
});

test('errors', async () => {
  const { errText } = await ui.load('lib/err.ts');
  assert.equal(errText('{"args":{},"code":"nameTaken"}'), '分类名称已存在');
  assert.equal(errText('{"args":{"backup":"D:\\\\x.db"},"code":"importRestoreFailed"}'), '导入失败，恢复也失败了，备份在 D:\\x.db');
  assert.equal(errText('os error 5'), 'os error 5');
  assert.equal(errText('{"code":"zzz"}'), '出错了（zzz）');
  assert.equal(errText(new Error('boom')), 'boom');
  const { describe } = await ui.load('lib/errlog.ts');
  assert.equal(describe('{"code":"ruleTaken","args":{"rule":"secret*"}}'), 'code ruleTaken');
  assert.equal(describe('{"args":{"rule":"secret*"},"code":"ruleTaken"}'), 'code ruleTaken');
  assert.equal(describe('plain'), 'plain');
});
