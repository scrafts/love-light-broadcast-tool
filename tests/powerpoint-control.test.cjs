const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const sourcePath = path.resolve(__dirname, '../electron/powerpoint-control.ts');
const compiled = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const controlModule = new Module(sourcePath, module);
controlModule.filename = sourcePath;
controlModule.paths = module.paths;
controlModule._compile(compiled.outputText, sourcePath);
const { validatePowerPointControlRequest, parsePowerPointState } = controlModule.exports;
const filePath = path.resolve('예배 자료', '주일 찬양.pptx');

test('accepts all supported control commands for an explicit deck', () => {
  for (const action of ['open', 'status', 'start', 'previous', 'next', 'end']) {
    assert.deepEqual(validatePowerPointControlRequest({ action, filePath }), { action, filePath });
  }
  assert.equal(validatePowerPointControlRequest({ action: 'goto', filePath, slideIndex: 3 }).slideIndex, 3);
  const sectionId = '{00000000-0000-0000-0000-000000000001}';
  assert.equal(validatePowerPointControlRequest({ action: 'section', filePath, sectionId }).sectionId, sectionId);
});

test('rejects invalid files, lock files, and unsupported commands before starting a script', () => {
  for (const request of [
    null, {}, { filePath, action: 'quit' }, { filePath: 'relative.pptx', action: 'open' },
    { filePath: path.resolve('file.exe'), action: 'open' },
    { filePath: path.resolve('~$주일.pptx'), action: 'open' },
  ]) assert.throws(() => validatePowerPointControlRequest(request));
});

test('rejects invalid slide numbers, including values received from untyped IPC', () => {
  for (const slideIndex of [undefined, 0, -1, 1.5, NaN, Infinity, '3', Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => validatePowerPointControlRequest({ action: 'goto', filePath, slideIndex }));
  }
});

test('accepts only stable positive slide IDs for verse navigation', () => {
  assert.equal(validatePowerPointControlRequest({ action: 'slide', filePath, slideId: 6634 }).slideId, 6634);
  for (const slideId of [undefined, 0, -1, 1.1, '6634', 2147483648]) {
    assert.throws(() => validatePowerPointControlRequest({ action: 'slide', filePath, slideId }));
  }
});

test('reads Unicode text boxes and stable slide IDs, rejecting truncated content', () => {
  const content = `__LLBT_STATE__|1|1|0\n__LLBT_CURRENT_ID__|123\n__LLBT_SLIDES__|1\n__LLBT_SLIDE__|1|123|0\n__LLBT_SHAPE__|1|10|20|30|40|${encodeName('가사')}|${encodeName('첫째 줄\r둘째 줄')}`;
  const state = parsePowerPointState(content, filePath);
  assert.equal(state.currentSlideId, 123);
  assert.equal(state.content.slides[0].shapes[0].text, '첫째 줄\r둘째 줄');
  assert.throws(() => parsePowerPointState('__LLBT_STATE__|1|2|0\n__LLBT_SLIDES__|2\n__LLBT_SLIDE__|1|123|0', filePath));
});

test('requires a stable PowerPoint section ID to jump to a section', () => {
  for (const sectionId of [undefined, '', 1, '찬양', '1', '{invalid}', '"\r\n']) {
    assert.throws(() => validatePowerPointControlRequest({ action: 'section', filePath, sectionId }));
  }
});

test('parses editing and slide show states without altering Korean file paths', () => {
  assert.deepEqual(parsePowerPointState('__LLBT_STATE__|3|12|1\r\n', filePath), {
    filePath, currentSlide: 3, slideCount: 12, isSlideShow: true, sections: [],
  });
  assert.equal(parsePowerPointState('host output\n__LLBT_STATE__|1|1|0\n', filePath).isSlideShow, false);
});

const sectionId = (number) => `{00000000-0000-0000-0000-${String(number).padStart(12, '0')}}`;
const encodeName = (name) => name.split('').map((unit) => unit.charCodeAt(0).toString(16).padStart(4, '0')).join('');
const sectionLine = (id, start, count, name, visible = count > 0 ? '1' : '0') => `__LLBT_SECTION__|${id}|${start}|${count}|${encodeName(name)}|${visible}`;

test('reads an all-missing deck with zero slides and preserved empty sections', () => {
  const output = ['__LLBT_STATE__|0|0|0', '__LLBT_SECTIONS__|2', sectionLine(sectionId(1), -1, 0, '1'),
    sectionLine(sectionId(2), -1, 0, '2'), '__LLBT_SLIDES__|0'].join('\n');
  const state = parsePowerPointState(output, filePath);
  assert.equal(state.currentSlide, 0);
  assert.equal(state.slideCount, 0);
  assert.deepEqual(state.content.slides, []);
  assert.deepEqual(state.sections.map((section) => [section.name, section.firstSlide, section.hasVisibleSlides]),
    [['1', null, false], ['2', null, false]]);
  assert.throws(() => parsePowerPointState('__LLBT_STATE__|0|0|1', filePath));
});

test('reads ordered sections, duplicate names, empty sections, and Unicode without delimiter collisions', () => {
  const name = '찬양 | "기도"\n🙏';
  const output = ['__LLBT_STATE__|1|4|0', '__LLBT_SECTIONS__|3',
    sectionLine(sectionId(1), 1, 2, name), sectionLine(sectionId(2), -1, 0, ''),
    sectionLine(sectionId(3), 3, 2, name, '0')].join('\r\n');
  assert.deepEqual(parsePowerPointState(output, filePath).sections, [
    { id: sectionId(1), firstSlide: 1, slideCount: 2, name, hasVisibleSlides: true },
    { id: sectionId(2), firstSlide: null, slideCount: 0, name: '', hasVisibleSlides: false },
    { id: sectionId(3), firstSlide: 3, slideCount: 2, name, hasVisibleSlides: false },
  ]);
});

test('rejects incomplete or inconsistent section metadata instead of offering incorrect destinations', () => {
  const valid = sectionLine(sectionId(1), 1, 2, '찬양');
  for (const metadata of [
    '__LLBT_SECTIONS__|1', '__LLBT_SECTIONS__|-1', valid,
    `__LLBT_SECTIONS__|2\n${valid}\n${valid}`,
    `__LLBT_SECTIONS__|1\n${sectionLine(sectionId(1), 4, 2, '찬양')}`,
    `__LLBT_SECTIONS__|1\n${sectionLine(sectionId(1), 1, 0, '')}`,
    `__LLBT_SECTIONS__|1\n${sectionLine(sectionId(1), -1, 0, '', '1')}`,
    `__LLBT_SECTIONS__|1\n${sectionLine(sectionId(1), 1, 2, '광고', 'yes')}`,
    '__LLBT_SECTIONS__|1\n__LLBT_SECTION__|bad-id|1|2|abcd',
    `__LLBT_SECTIONS__|1\n__LLBT_SECTION__|${sectionId(1)}|1|2|GGGG`,
  ]) assert.throws(() => parsePowerPointState(`__LLBT_STATE__|1|4|0\n${metadata}`, filePath));
});

test('does not expose controls when the script returns missing or inconsistent state', () => {
  for (const output of [
    '', '__LLBT_CONTROL_ERROR__|NOT_OPEN', '__LLBT_STATE__|0|10|1',
    '__LLBT_STATE__|11|10|1', '__LLBT_STATE__|1|0|0', '__LLBT_STATE__|1.5|10|1',
    '__LLBT_STATE__|1|10|unknown', '__LLBT_STATE__|1|10|1|extra',
  ]) assert.throws(() => parsePowerPointState(output, filePath));
});
