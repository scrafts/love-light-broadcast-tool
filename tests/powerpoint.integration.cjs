const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const { runPowerPointControl } = require('../dist-electron/powerpoint-control.js');

test('controls real PowerPoint and preserves the other open presentation', { timeout: 120000 }, async () => {
  assert.equal(process.platform, 'win32', 'This integration check requires Windows and Microsoft PowerPoint.');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'llbt-powerpoint-'));
  const filePath = path.join(directory, 'integration main.pptx');
  const fixtureScript = path.resolve(__dirname, 'fixtures/powerpoint-fixture.ps1');
  const controlScript = path.resolve(__dirname, '../electron/powerpoint-control.vbs');
  const fixture = async (action, extra = []) => {
    const { stdout } = await exec('powershell.exe', [
      '-NoProfile', '-STA', '-File', fixtureScript, '-Action', action, '-Directory', directory, ...extra,
    ], { windowsHide: true, timeout: 30000, encoding: 'utf8' });
    return stdout.trim() ? JSON.parse(stdout.trim()) : null;
  };
  const control = (action, slideIndex, sectionId) => runPowerPointControl({ filePath, action, slideIndex, sectionId }, controlScript);
  let setup;
  try {
    setup = await fixture('Setup');
    console.log(`PowerPoint ${setup.version}: created disposable 4-slide and 2-slide decks.`);
    const initial = await control('open');
    assert.equal(initial.currentSlide, 1);
    assert.equal(initial.slideCount, 4);
    assert.equal(initial.isSlideShow, false);
    assert.deepEqual(initial.sections.map(({ name, firstSlide, slideCount }) => ({ name, firstSlide, slideCount })), [
      { name: '찬양', firstSlide: 1, slideCount: 2 },
      { name: 'Empty', firstSlide: null, slideCount: 0 },
      { name: '말씀', firstSlide: 3, slideCount: 2 },
    ]);
    const wordSectionId = initial.sections[2].id;
    await assert.rejects(control('section', undefined, initial.sections[1].id), /슬라이드가 없습니다/);
    await fixture('ActivateOther');
    assert.equal((await control('next')).currentSlide, 2);
    let actual = await fixture('Inspect');
    assert.equal(actual.main.currentSlide, 2, 'PowerPoint actually moved the selected deck');
    assert.equal(actual.other.currentSlide, 1, 'The other active deck was not moved');
    assert.equal((await control('previous')).currentSlide, 1);
    assert.equal((await control('previous')).currentSlide, 1, 'First slide is a boundary');
    assert.equal((await control('goto', 3)).currentSlide, 3);
    assert.equal((await control('section', undefined, initial.sections[0].id)).currentSlide, 1);
    assert.equal((await control('section', undefined, wordSectionId)).currentSlide, 3);
    await assert.rejects(control('goto', 5), /슬라이드 번호/);
    assert.equal((await control('status')).currentSlide, 3);

    assert.equal((await control('start')).isSlideShow, true);
    actual = await fixture('Inspect');
    assert.equal(actual.main.isSlideShow, true);
    assert.equal(actual.main.currentSlide, 3, 'The show starts at the selected slide');
    assert.equal((await control('next')).currentSlide, 4);
    assert.equal((await control('next')).isSlideShow, true, 'Next at the last slide does not end the show');
    assert.equal((await control('previous')).currentSlide, 3);
    assert.equal((await control('goto', 2)).currentSlide, 2);
    assert.equal((await control('section', undefined, wordSectionId)).currentSlide, 3);
    assert.equal((await fixture('Inspect')).main.currentSlide, 3);
    await fixture('GoTo', ['-SlideIndex', '3']);
    assert.equal((await control('status')).currentSlide, 3, 'Status observes changes made outside the controller');
    assert.equal((await control('end')).isSlideShow, false);
    actual = await fixture('Inspect');
    assert.equal(actual.main.isSlideShow, false);
    assert.equal(actual.main.isOpen, true, 'Ending the show leaves the deck open');
    assert.equal(actual.other.isOpen, true);
    assert.equal(actual.other.currentSlide, 1);

    await fixture('RenameSection');
    const renamed = await control('status');
    assert.equal(renamed.sections[0].name, renamed.sections[2].name, 'Duplicate section names remain distinguishable by ID');
    await fixture('ShiftSection');
    assert.equal((await control('section', undefined, wordSectionId)).currentSlide, 4, 'Resolves a new first slide using the section ID');
    await fixture('DeleteSection');
    await assert.rejects(control('section', undefined, wordSectionId), /구역이 삭제되었거나 변경/);
    const otherState = await runPowerPointControl({ filePath: path.join(directory, 'integration other.pptx'), action: 'status' }, controlScript);
    assert.deepEqual(otherState.sections, [], 'A deck without sections remains controllable');

    await fixture('CloseMain');
    await assert.rejects(control('status'), /선택한 PPT가 닫혀/);
    assert.equal((await control('open')).currentSlide, 1, 'The closed deck can be reopened');
    console.log('Verified slide controls plus section listing, empty/duplicate/removed sections, live first-slide resolution, and section jumps in editing/show modes.');
  } finally {
    await fixture('Cleanup', setup?.startedApplication ? ['-QuitIfEmpty'] : []);
    // Only disposable files inside this exact test directory are removed.
    for (const name of ['integration main.pptx', 'integration other.pptx']) {
      fs.rmSync(path.join(directory, name), { force: true });
    }
    try { fs.rmdirSync(directory); } catch { /* PowerPoint may briefly retain its lock file. */ }
  }
});
