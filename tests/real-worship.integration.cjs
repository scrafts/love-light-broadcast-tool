require('./helpers/register-typescript.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const { runPowerPointControl } = require('../dist-electron/powerpoint-control.js');
const { startPowerPointWatcher } = require('../dist-electron/powerpoint-watch.js');
const { runPowerPointMerge } = require('../dist-electron/powerpoint-merge.js');
const { analyzePowerPointContent, getNextLyrics, getPassageButtonGroups } = require('../src/utils/powerpointContent.ts');

const waitFor = async (predicate) => {
  const deadline = Date.now() + 12000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for a real PowerPoint position event');
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
};

test('analyzes disposable copies of the three church decks and follows real PowerPoint changes', { timeout: 180000 }, async () => {
  const names = ['생방송자막(금).pptx', '생방송자막(수).pptx', '생방송자막(주일).pptx'];
  const expected = [
    { slides: 88, passages: 1, verses: 14, praise: 3, lyric: '모든 족속과 방언' },
    { slides: 54, passages: 2, verses: 22, praise: 2, lyric: '삼위일체께' },
    { slides: 129, passages: 6, verses: 9, praise: 6, lyric: '하늘의 문을 여소서' },
  ];
  const desktop = path.join(os.homedir(), 'Desktop');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'llbt-real-worship-'));
  const blankPath = path.join(directory, 'blank-songs.pptx');
  const slotPaths = [];
  const controlScript = path.resolve('electron/powerpoint-control.vbs');
  const helper = async (action, extra = []) => {
    const { stdout } = await exec('powershell.exe', ['-NoProfile', '-STA', '-File', path.resolve('tests/fixtures/real-worship.ps1'),
      '-Action', action, '-Directory', directory, ...extra], { windowsHide: true, timeout: 30000 });
    return stdout.trim() ? JSON.parse(stdout.trim()) : null;
  };
  const wasRunning = (await helper('Info')).running;
  const hashes = names.map((name) => crypto.createHash('sha256').update(fs.readFileSync(path.join(desktop, name))).digest('hex'));
  let stopWatcher;
  try {
    for (let index = 0; index < names.length; index++) {
      const name = names[index];
      const filePath = path.join(directory, name);
      fs.copyFileSync(path.join(desktop, name), filePath);
      const opened = await runPowerPointControl({ filePath, action: 'open' }, controlScript);
      const analysis = analyzePowerPointContent(opened.content, opened.sections);
      const reference = expected[index];
      assert.equal(opened.slideCount, reference.slides);
      for (const section of opened.sections) {
        assert.equal(section.hasVisibleSlides, opened.content.slides.some((slide) => !slide.hidden
          && section.firstSlide !== null && slide.index >= section.firstSlide
          && slide.index < section.firstSlide + section.slideCount));
      }
      assert.equal(analysis.passages.length, reference.passages);
      assert.equal(analysis.passages.reduce((count, group) => count + group.verses.length, 0), reference.verses);
      assert.equal(analysis.praiseSectionIds.length, reference.praise);
      assert.ok(getNextLyrics(analysis, opened.sections, 1).text.includes(reference.lyric));
      assert.equal(analysis.titleSlideIds.includes(opened.content.slides[0].id), true);
      assert.equal(getNextLyrics(analysis, opened.sections, 1).isTitle, false);
      if (index === 2) {
        const groups = getPassageButtonGroups(analysis);
        assert.equal(groups.length, 2);
        assert.deepEqual(groups[1].buttons.map((button) => button.label), ['롬 5:1', '롬 5:5',
          '롬 5:8', '갈 5:16', '갈 5:22', '갈 5:23']);
        assert.equal(getNextLyrics(analysis, opened.sections, 31).isTitle, true);
        const ads = opened.sections.find((section) => section.name === '광고');
        await helper('HideSection', ['-FileName', name, '-SlideIndex', String(ads.firstSlide)]);
        assert.equal((await runPowerPointControl({ filePath, action: 'status' }, controlScript))
          .sections.find((section) => section.id === ads.id).hasVisibleSlides, false);
        await assert.rejects(runPowerPointControl({ filePath, action: 'section', sectionId: ads.id }, controlScript), /모든 슬라이드가 숨겨/);
        const visibleIndex = ads.firstSlide + ads.slideCount - 1;
        await helper('ShowSlide', ['-FileName', name, '-SlideIndex', String(visibleIndex)]);
        assert.equal((await runPowerPointControl({ filePath, action: 'status' }, controlScript))
          .sections.find((section) => section.id === ads.id).hasVisibleSlides, true);
        assert.equal((await runPowerPointControl({ filePath, action: 'section', sectionId: ads.id }, controlScript)).currentSlide,
          visibleIndex, 'A section jump skips its hidden first slide');
        await runPowerPointControl({ filePath, action: 'start' }, controlScript);
        await helper('Move', ['-FileName', name, '-SlideIndex', '1']);
        assert.equal((await runPowerPointControl({ filePath, action: 'section', sectionId: ads.id }, controlScript)).currentSlide,
          visibleIndex, 'Slide-show section jumps also skip hidden slides');
        await runPowerPointControl({ filePath, action: 'end' }, controlScript);
      }
      const verse = analysis.passages[0].verses[0];
      const moved = await runPowerPointControl({ filePath, action: 'slide', slideId: verse.slideIds[0] }, controlScript);
      assert.equal(moved.currentSlideId, verse.slideIds[0]);
      assert.equal(moved.currentSlide, verse.firstSlide);
      const continuation = analysis.passages.flatMap((group) => group.verses).find((item) => item.slideIds.length > 1);
      if (index < 2) assert.ok(continuation, 'Real split verses are detected');
      if (continuation) {
        await runPowerPointControl({ filePath, action: 'slide', slideId: continuation.slideIds[1] }, controlScript);
        assert.equal((await runPowerPointControl({ filePath, action: 'slide', slideId: continuation.slideIds[0] }, controlScript)).currentSlideId,
          continuation.slideIds[0], 'A verse button goes to its first continuation slide');
      }
      console.log(`${name}: ${reference.passages} passage groups, ${reference.verses} verse buttons, ${reference.praise} song sections verified.`);
    }
    fs.copyFileSync(path.join(directory, names[2]), blankPath);
    await runPowerPointMerge({ sourcePaths: [], basePath: blankPath }, path.resolve('electron/powerpoint-merge.vbs'));
    const blank = await runPowerPointControl({ filePath: blankPath, action: 'open' }, controlScript);
    assert.equal(blank.slideCount, 1, 'All-missing songs produce a blank deck for manual preparation');
    assert.equal(blank.content.slides[0].shapes.length, 0);
    const cases = [
      { name: 'middle', paths: [blankPath, null, blankPath], counts: [1, 0, 1] },
      { name: 'edges', paths: [null, blankPath, null], counts: [0, 1, 0] },
      { name: 'adjacent', paths: [blankPath, null, null, blankPath], counts: [1, 0, 0, 1] },
      { name: 'leading-adjacent', paths: [null, null, blankPath], counts: [0, 0, 1] },
      { name: 'trailing-adjacent', paths: [blankPath, null, null], counts: [1, 0, 0] },
      { name: 'all', paths: [null, null], counts: [0, 0] },
      { name: 'closing', paths: [blankPath], closing: '봉헌', counts: [1, 0] },
    ];
    for (const scenario of cases) {
      const slotPath = path.join(directory, `slots-${scenario.name}.pptx`);
      slotPaths.push(slotPath);
      fs.copyFileSync(path.join(directory, names[2]), slotPath);
      await runPowerPointMerge({ sourcePaths: scenario.paths, basePath: slotPath, closingSectionName: scenario.closing },
        path.resolve('electron/powerpoint-merge.vbs'));
      const state = await runPowerPointControl({ filePath: slotPath, action: 'open' }, controlScript);
      assert.deepEqual(state.sections.map((section) => section.name),
        [...scenario.paths.map((_, index) => String(index + 1)), ...(scenario.closing ? [scenario.closing] : [])]);
      assert.deepEqual(state.sections.map((section) => section.slideCount), scenario.counts);
      assert.equal(state.slideCount, scenario.counts.reduce((sum, count) => sum + count, 0));
      for (const section of state.sections.filter((item) => item.slideCount === 0)) {
        assert.equal(section.firstSlide, null);
        assert.equal(section.hasVisibleSlides, false);
      }
      if (scenario.name === 'all') {
        const observed = [];
        stopWatcher = startPowerPointWatcher(slotPath, path.resolve('electron/powerpoint-watch.ps1'),
          (position) => observed.push(position), () => {});
        await waitFor(() => observed.some((position) => position.slideCount === 0 && !position.error));
        await helper('AddSlide', ['-FileName', path.basename(slotPath)]);
        await waitFor(() => observed.some((position) => position.slideCount === 1 && !position.error));
        stopWatcher(); stopWatcher = undefined;
        assert.equal((await runPowerPointControl({ filePath: slotPath, action: 'content' }, controlScript)).slideCount, 1);
      }
      console.log(`Preserved empty song sections: ${scenario.name}.`);
    }
    const filePath = path.join(directory, names[0]);
    const positions = [];
    let watchFailure = false;
    stopWatcher = startPowerPointWatcher(filePath, path.resolve('electron/powerpoint-watch.ps1'),
      (position) => positions.push({ ...position, at: Date.now() }), () => { watchFailure = true; });
    await waitFor(() => positions.some((position) => !position.error));
    let startedAt = Date.now();
    await helper('Move', ['-FileName', names[0], '-SlideIndex', '2']);
    await waitFor(() => positions.some((position) => position.currentSlide === 2 && position.at >= startedAt));
    console.log(`External editing-view move observed in ${positions.find((p) => p.currentSlide === 2 && p.at >= startedAt).at - startedAt} ms (including command startup).`);
    await runPowerPointControl({ filePath, action: 'start' }, controlScript);
    await waitFor(() => positions.some((position) => position.isSlideShow === true));
    startedAt = Date.now();
    await helper('Move', ['-FileName', names[0], '-SlideIndex', '3']);
    await waitFor(() => positions.some((position) => position.currentSlide === 3 && position.isSlideShow && position.at >= startedAt));
    assert.equal(watchFailure, false);
    await runPowerPointControl({ filePath, action: 'end' }, controlScript);
    console.log('Persistent read-only monitor follows editing and slide-show moves.');
  } finally {
    stopWatcher?.();
    await helper('Cleanup', wasRunning ? [] : ['-QuitIfEmpty']);
    fs.rmSync(blankPath, { force: true });
    for (const filePath of slotPaths) fs.rmSync(filePath, { force: true });
    for (let index = 0; index < names.length; index++) {
      assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(desktop, names[index]))).digest('hex'), hashes[index], 'Original deck is unchanged');
      fs.rmSync(path.join(directory, names[index]), { force: true });
    }
    try { fs.rmdirSync(directory); } catch {}
  }
});
