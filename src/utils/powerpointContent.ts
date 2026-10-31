import { BIBLE_BOOK_METADATA } from '../data/bibleData';
import type { PowerPointContent, PowerPointSection, PowerPointSlide, PowerPointTextShape } from '../types/electron';

export type VerseTarget = { verse: number; slideIds: number[]; firstSlide: number; text: string };
export type PassageGroup = { key: string; sectionId: string; sectionName: string; book: string; chapter: number;
  range: string; verses: VerseTarget[] };
export type WorshipContent = { slides: PowerPointSlide[]; passages: PassageGroup[]; praiseSectionIds: string[];
  lyrics: Record<number, string>; titleSlideIds: number[] };
export type PassageButtonGroup = { key: string; title: string; compact: boolean;
  buttons: (VerseTarget & { key: string; label: string })[] };

const isBulletin = (name: string) => name.replace(/\s/g, '').includes('(주보)');
const bookAbbreviations = new Map(BIBLE_BOOK_METADATA.map((book) => [book.name, book.abbr]));

export const getPassageButtonGroups = (analysis: WorshipContent): PassageButtonGroup[] => {
  const result: PassageButtonGroup[] = [];
  let bulletin: PassageButtonGroup | undefined;
  for (const passage of analysis.passages) {
    const merged = isBulletin(passage.sectionName);
    let group: PassageButtonGroup;
    if (merged) {
      if (!bulletin) {
        bulletin = { key: 'bulletin', title: '추가본문 (주보)', compact: false, buttons: [] };
        result.push(bulletin);
      }
      group = bulletin;
    } else {
      group = { key: passage.key, title: `${passage.sectionName} · ${passage.book} ${passage.range}`,
        compact: passage.sectionName.replace(/\s/g, '') === '말씀', buttons: [] };
      result.push(group);
    }
    group.buttons.push(...passage.verses.map((verse) => ({ ...verse, key: `${passage.key}|${verse.verse}`,
      label: merged ? `${bookAbbreviations.get(passage.book) ?? passage.book} ${passage.chapter}:${verse.verse}`
        : group.compact ? String(verse.verse) : `${verse.verse}절` })));
  }
  return result;
};

const clean = (text: string) => text.replace(/\r\n?|\v/g, '\n').replace(/\u00a0/g, ' ').trim();
const bookNames = new Map(BIBLE_BOOK_METADATA.flatMap((book) => [[book.name, book.name], [book.abbr, book.name]] as const));

export const parseBibleReference = (text: string) => {
  const compact = clean(text).replace(/\s/g, '');
  const match = compact.match(/^([가-힣1-3]+?)(\d{1,3}):(\d{1,3})(?:[~～\-–](?:(\d{1,3}):)?(\d{1,3}))?$/);
  // A colon is required so a hymn number or other ordinary number is never a reference.
  if (!match || !compact.includes(':') || !bookNames.has(match[1])) return null;
  const chapter = Number(match[2]);
  const start = Number(match[3]);
  const endChapter = match[4] ? Number(match[4]) : chapter;
  const end = match[5] ? Number(match[5]) : start;
  if (chapter < 1 || start < 1 || end < 1 || endChapter !== chapter || end < start) return null;
  return { book: bookNames.get(match[1])!, chapter, start, end, range: `${chapter}:${start}${start === end ? '' : `~${end}`}` };
};

const sectionForSlide = (sections: PowerPointSection[], index: number) => sections.find((section) => (
  section.firstSlide !== null && index >= section.firstSlide && index < section.firstSlide + section.slideCount
));

export const shouldShowPassages = (sections: PowerPointSection[], currentSlide: number) => {
  const section = sectionForSlide(sections, currentSlide);
  return Boolean(section && /^(?:말씀|추가본문(?:\(주보\))?|후속본문)$/.test(section.name.replace(/\s/g, '')));
};

const findScripture = (slide: PowerPointSlide) => {
  for (const label of slide.shapes) {
    const reference = parseBibleReference(label.text);
    if (!reference) continue;
    // In these decks, scripture labels are at the left and the body is a separate
    // wide box at the right. Sermon title cards have the reference below the title.
    const body = slide.shapes.filter((shape) => shape !== label && shape.left >= label.left + label.width * 0.8
      && shape.width > label.width && /[가-힣]/.test(shape.text))
      .sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (body) return { reference, text: clean(body.text) };
  }
  return null;
};

const lyricShape = (slide: PowerPointSlide): PowerPointTextShape | undefined => (
  [...slide.shapes].filter((shape) => /[가-힣a-z]/i.test(shape.text))
    .sort((a, b) => b.top - a.top || b.width * b.height - a.width * a.height)[0]
);

export const analyzePowerPointContent = (content: PowerPointContent, sections: PowerPointSection[]): WorshipContent => {
  const passages: PassageGroup[] = [];
  const groups = new Map<string, PassageGroup>();
  const lyrics: Record<number, string> = {};
  const titleSlideIds: number[] = [];
  const praiseSectionIds: string[] = [];
  let previous: { key: string; verse: number; continues: boolean; target: VerseTarget } | null = null;

  for (const slide of content.slides) {
    const section = sectionForSlide(sections, slide.index);
    if (section?.name.replace(/\s/g, '').includes('추가본문') && !isBulletin(section.name)) {
      previous = null;
      continue;
    }
    const scripture = findScripture(slide);
    if (!scripture || slide.hidden) { previous = null; continue; }
    const { reference, text } = scripture;
    const key = `${section?.id ?? ''}|${reference.book}|${reference.range}`;
    const number = text.match(/^(\d{1,3})(?=\s|[.)、])/);
    let verse = number ? Number(number[1]) : reference.start === reference.end ? reference.start : null;
    if (verse === null && previous?.key === key && previous.continues) verse = previous.verse;
    if (verse === null || verse < reference.start || verse > reference.end) { previous = null; continue; }

    let group = groups.get(key);
    if (!group) {
      group = { key, sectionId: section?.id ?? '', sectionName: section?.name ?? '본문', book: reference.book,
        chapter: reference.chapter, range: reference.range, verses: [] };
      groups.set(key, group);
      passages.push(group);
    }
    let target = group.verses.find((item) => item.verse === verse);
    if (!target) {
      target = { verse, slideIds: [], firstSlide: slide.index, text };
      group.verses.push(target);
    }
    target.slideIds.push(slide.id);
    previous = { key, verse, target, continues: /\(\s*계속\s*\)\s*$/.test(text) };
  }

  const songShapes: { slideId: number; shape: PowerPointTextShape }[] = [];
  for (const section of sections) {
    const name = section.name.replace(/\s/g, '');
    // Numeric opening song sections plus the named song sections in the supplied
    // church templates; creed/prayer/sermon/announcements are deliberately excluded.
    if (!/^(?:\d+|임재|찬송가|봉헌|끝송|찬양.*|경배와찬양.*)$/.test(name) || section.firstSlide === null) continue;
    const slides = content.slides.filter((slide) => slide.index >= section.firstSlide!
      && slide.index < section.firstSlide! + section.slideCount && !slide.hidden);
    if (slides.length === 0 || slides.some((slide) => findScripture(slide))) continue;
    praiseSectionIds.push(section.id);
    for (const slide of slides) {
      const shape = lyricShape(slide);
      if (shape) {
        lyrics[slide.id] = clean(shape.text);
        songShapes.push({ slideId: slide.id, shape });
      }
    }
  }
  // The supplied templates use short single-line boxes for title cards, including
  // interludes, and taller boxes for lyrics. A one-line lyric in a normal lyric
  // box must remain a lyric. Compare relative heights to support COM/XML units.
  const heights = songShapes.map(({ shape }) => shape.height).sort((a, b) => a - b);
  const lyricHeight = heights[Math.floor(heights.length / 2)] ?? 0;
  for (const { slideId, shape } of songShapes) {
    if (shape.height > 0 && shape.height < lyricHeight * 0.7 && !lyrics[slideId].includes('\n')) {
      titleSlideIds.push(slideId);
    }
  }
  return { slides: content.slides, passages, praiseSectionIds, lyrics, titleSlideIds };
};

export const getNextLyrics = (analysis: WorshipContent, sections: PowerPointSection[], currentSlide: number) => {
  const section = sectionForSlide(sections, currentSlide);
  if (!section || !analysis.praiseSectionIds.includes(section.id)) return null;
  const next = analysis.slides.find((slide) => slide.index > currentSlide && !slide.hidden);
  if (!next) return null;
  const nextSection = sectionForSlide(sections, next.index);
  if (!nextSection) {
    return { sectionName: section.name, text: '다음 슬라이드의 구역을 확인하지 못했습니다.', isTitle: false };
  }
  if (!analysis.praiseSectionIds.includes(nextSection.id)) return null;
  return { sectionName: section.name, text: analysis.lyrics[next.id] ?? '',
    isTitle: analysis.titleSlideIds.includes(next.id) };
};
