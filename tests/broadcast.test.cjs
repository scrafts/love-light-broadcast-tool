require('./helpers/register-typescript.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const App = require('../src/App.tsx').default;
const { formatSongTitle, formatClosingSong } = require('../src/utils/index.ts');

test('broadcast tools render directly without tabs or desktop integrations', () => {
  const markup = renderToStaticMarkup(React.createElement(App));
  for (const label of ['예배 정보', '찬양 목록', '방송 제목 복사', '방송 설명 복사',
    '카톡 링크 복사']) {
    assert.ok(markup.includes(label), label);
  }
  assert.doesNotMatch(markup, /PPT|PowerPoint|시계|오차|예배 진행|최종점검|DVR|OBS/);
  assert.doesNotMatch(markup, /role="tab(?:list|panel)?"/);
});

test('connected hymns still expand for broadcast descriptions', () => {
  assert.equal(formatSongTitle('7 + 264'),
    '성부 성자 성령 (새찬송가 7장) + 정결하게 하는 샘이 (새찬송가 264장)');
  assert.equal(formatSongTitle('일반 찬양 + 7'),
    '일반 찬양 + 성부 성자 성령 (새찬송가 7장)');
  assert.equal(formatSongTitle('성부 성자 성령', { forceNonHymn: true }), '성부 성자 성령');
  assert.equal(formatClosingSong('!'), '사랑찬양단');
});
