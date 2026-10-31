require('./helpers/register-typescript.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analyzePowerPointContent, parseBibleReference, getNextLyrics, getPassageButtonGroups, shouldShowPassages } = require('../src/utils/powerpointContent.ts');
const shape = (text, left = 300, top = 400, width = 700, height = 100) => ({ text, left, top, width, height, name: 'TextBox' });
const scripture = (index, body, reference) => ({ index, id: index + 100, hidden: false,
  shapes: [shape(body), shape(reference, 50, 450, 150, 100)] });
const section = (id, name, firstSlide, slideCount) => ({ id, name, firstSlide, slideCount });

test('reads full names and abbreviations across line breaks, not hymns or dummy labels', () => {
  assert.deepEqual(parseBibleReference('요한복음\n15:9~11'), { book: '요한복음', chapter: 15, start: 9, end: 11, range: '15:9~11' });
  assert.equal(parseBibleReference('롬 5:1').book, '로마서');
  assert.equal(parseBibleReference('요한1서 1:1').book, '요한1서');
  for (const text of ['새찬송가264장', '본문 1:1~18', '열왕기상 16:29~17:7', '요한복음 15:11~9']) {
    assert.equal(parseBibleReference(text), null);
  }
});

test('maps continuations to the first slide of the same verse without inventing missing verses', () => {
  const slides = [scripture(1, '1 첫 본문 (계속)', '요한계시록\n3:1~6'),
    scripture(2, '이어지는 본문', '요한계시록\n3:1~6'),
    scripture(3, '3 세 번째 절', '요한계시록\n3:1~6')];
  const result = analyzePowerPointContent({ slides }, [section('bible', '말씀', 1, 3)]);
  assert.deepEqual(result.passages[0].verses.map(({ verse, slideIds }) => ({ verse, slideIds })), [
    { verse: 1, slideIds: [101, 102] }, { verse: 3, slideIds: [103] },
  ]);
});

test('infers a single verse from its reference but excludes sermon title cards', () => {
  const slides = [scripture(1, '그러므로 우리가 믿음으로', '로마서\n5:1'),
    { index: 2, id: 102, hidden: false, shapes: [shape('동행의 열매', 100, 400, 800), shape('요한복음 15:9~11', 400, 550, 300)] }];
  const result = analyzePowerPointContent({ slides }, [section('bible', '추가본문 (주보)', 1, 2)]);
  assert.equal(result.passages.length, 1);
  assert.equal(result.passages[0].verses[0].verse, 1);
});

test('does not attach an unnumbered slide across a reference or continuation boundary', () => {
  const slides = [scripture(1, '1 본문 (계속)', '사도행전\n10:1~8'),
    scripture(2, '다른 범위의 본문', '사도행전\n10:9~22')];
  const result = analyzePowerPointContent({ slides }, [section('bible', '말씀', 1, 2)]);
  assert.equal(result.passages.length, 1);
  assert.deepEqual(result.passages[0].verses[0].slideIds, [101]);
});

test('previews only lyric boxes, crosses adjacent song sections, and stops at the creed', () => {
  const slides = [1, 2, 3, 4].map((index) => ({ id: index + 100, index, hidden: false,
    shapes: [shape('곡 제목', 10, 300, 200, 60), shape(`다음 가사 ${index}\n둘째 줄`, 200, 400, 600, 120)] }));
  const sections = [section('song1', '1', 1, 2), section('song2', '2', 3, 1), section('creed', '사도신경', 4, 1)];
  const analysis = analyzePowerPointContent({ slides }, sections);
  assert.equal(getNextLyrics(analysis, sections, 1).text, '다음 가사 2\n둘째 줄');
  assert.equal(getNextLyrics(analysis, sections, 2).text, '다음 가사 3\n둘째 줄');
  assert.equal(getNextLyrics(analysis, sections, 3), null);
  assert.equal(getNextLyrics(analysis, sections, 4), null);
});

test('hidden slides are not previewed or offered as verse targets', () => {
  const slides = [scripture(1, '1 본문', '요한복음\n1:1'), { ...scripture(2, '2 본문', '요한복음\n1:2'), hidden: true }];
  const analysis = analyzePowerPointContent({ slides }, [section('bible', '말씀', 1, 2)]);
  assert.equal(analysis.passages.length, 1);
  assert.equal(analysis.passages[0].verses.length, 1);
});

test('omits untagged additional passages and merges bulletin references into one button group', () => {
  const slides = [scripture(1, '9 본문', '요한복음 15:9~11'),
    scripture(2, '추가 구절', '로마서 5:1'), scripture(3, '5 주보 본문 (계속)', '로마서 5:5'),
    scripture(4, '이어지는 주보 본문', '로마서 5:5'), scripture(5, '22 주보 본문', '갈라디아서 5:22~23'),
    scripture(6, '7 후속 본문', '요한계시록 3:7~22')];
  const sections = [section('main', '말씀', 1, 1), section('extra', '추가본문', 2, 1),
    section('bulletin', '추가본문 (주보)', 3, 3), section('follow', '후속본문', 6, 1)];
  const analysis = analyzePowerPointContent({ slides }, sections);
  const groups = getPassageButtonGroups(analysis);
  assert.equal(analysis.passages.some((group) => group.sectionId === 'extra'), false);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].buttons[0].label, '9');
  assert.equal(groups[0].compact, true);
  assert.equal(groups[1].title, '추가본문 (주보)');
  assert.equal(groups[1].compact, false);
  assert.deepEqual(groups[1].buttons.map((button) => button.label), ['롬 5:5', '갈 5:22']);
  assert.deepEqual(groups[1].buttons[0].slideIds, [103, 104]);
  assert.equal(groups[2].buttons[0].label, '7절');
});

test('hides lyrics at the end or before a non-song section, skipping hidden slides, and distinguishes missing sections', () => {
  const slides = [1, 2, 3].map((index) => ({ id: index + 100, index, hidden: index === 2,
    shapes: [shape(`가사 ${index}`)] }));
  const sections = [section('song', '1', 1, 2), section('word', '말씀', 3, 1)];
  const analysis = analyzePowerPointContent({ slides }, sections);
  assert.equal(getNextLyrics(analysis, sections, 1), null, 'Hidden lyrics are skipped before the non-song section');
  const songOnly = [section('song', '끝송', 1, 3)];
  const end = analyzePowerPointContent({ slides }, songOnly);
  assert.equal(getNextLyrics(end, songOnly, 3), null, 'The last visible slide has no lyrics panel');
  assert.equal(getNextLyrics(end, songOnly, 1).text, '가사 3', 'Hidden slides are skipped when another lyric exists');
  const missing = getNextLyrics(analysis, [section('song', '1', 1, 2)], 1);
  assert.equal(missing.text, '다음 슬라이드의 구역을 확인하지 못했습니다.');
});

test('offers scripture buttons only while in scripture sections, including bulletin and Wednesday follow-up', () => {
  const sections = [section('song', '1', 1, 2), section('main', '말씀', 3, 3),
    section('bulletin', '추가본문 (주보)', 6, 1), section('extra', '추가본문', 7, 2),
    section('offering', '봉헌', 9, 2), section('ads', '광고', 11, 2),
    section('follow', '후속본문', 13, 2)];
  for (const index of [3, 5, 6, 7, 8, 13, 14]) assert.equal(shouldShowPassages(sections, index), true);
  for (const index of [0, 1, 2, 9, 10, 11, 12, 15]) assert.equal(shouldShowPassages(sections, index), false);
});

test('marks opening and interlude title cards but keeps a one-line lyric as lyrics', () => {
  const slides = ['곡 제목', '첫 가사\n둘째 줄', '한 줄 가사', '곡 제목', '마지막 가사\n둘째 줄']
    .map((text, i) => ({ index: i + 1, id: i + 101, hidden: false,
      shapes: [shape(text, 200, 400, 600, i === 0 || i === 3 ? 65 : 120)] }));
  const sections = [section('song', '1', 1, 5)];
  const analysis = analyzePowerPointContent({ slides }, sections);
  assert.deepEqual(analysis.titleSlideIds, [101, 104]);
  assert.equal(getNextLyrics(analysis, sections, 2).isTitle, false);
  assert.equal(getNextLyrics(analysis, sections, 3).isTitle, true);
  assert.equal(getNextLyrics(analysis, sections, 3).text, '곡 제목');
});
