import React, { useRef, useEffect } from 'react';
import { getHymnTitleByNumber, findHymnByTitle, splitCombinedSongTitles } from '../utils';

interface SongListProps {
  songs: string[];
  pptFolderPath: string;
  pptMatches: Array<Array<{
    status: 'matching' | 'matched' | 'missing' | 'ambiguous';
    filePath?: string;
    message: string;
    options?: Array<{ filePath: string; label: string }>;
  }>>;
  forcedNonHymnSongs: boolean[];
  openingPptKey: string | null;
  onSongChange: (index: number, value: string) => void;
  onPptMatchSelect: (songIndex: number, partIndex: number, filePath: string) => void;
  onOpenMatchedPowerPoint: (songIndex: number, partIndex: number) => void;
  onForceNonHymnChange: (index: number, value: boolean) => void;
  onAddSong: (index?: number) => void;
  onRemoveSong: (index: number) => void;
}

export const SongList: React.FC<SongListProps> = ({
  songs,
  pptFolderPath,
  pptMatches,
  forcedNonHymnSongs,
  openingPptKey,
  onSongChange,
  onPptMatchSelect,
  onOpenMatchedPowerPoint,
  onForceNonHymnChange,
  onAddSong,
  onRemoveSong
}) => {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const prevLengthRef = useRef(songs.length);
  const focusIndexRef = useRef<number | null>(null);

  useEffect(() => {
    if (songs.length > prevLengthRef.current) {
      // 추가된 위치로 포커스 이동 (지정된 인덱스가 있으면 거기, 없으면 마지막)
      const targetIndex = focusIndexRef.current !== null ? focusIndexRef.current : songs.length - 1;
      inputRefs.current[targetIndex]?.focus();
      focusIndexRef.current = null;
    }
    prevLengthRef.current = songs.length;
  }, [songs.length]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.nativeEvent.isComposing) return;

    if (e.key === 'Enter') {
      e.preventDefault();
      if (index === songs.length - 1) {
        onAddSong(); // 마지막이면 맨 뒤 추가
      } else {
        inputRefs.current[index + 1]?.focus();
      }
    }
  };

  const handleAddClick = (index: number) => {
    focusIndexRef.current = index + 1;
    onAddSong(index);
  };

  return (
    <section className="glass-card">
      <div className="song-list-header">
        <h2 className="section-title">찬양 목록</h2>
      </div>
      <div style={{ marginBottom: '0', overflowY: 'auto' }}>
        {songs.map((song, idx) => {
          const trimmed = song.trim();
          const isForcedNonHymn = forcedNonHymnSongs[idx] ?? false;
          const songParts = splitCombinedSongTitles(song);
          const numericHymnPreviews = songParts.flatMap((songPart) => {
            if (!/^\d+$/.test(songPart)) return [];

            const title = getHymnTitleByNumber(songPart);
            return title ? [{ number: Number(songPart), title }] : [];
          });
          const showCombinedHymnPreview = numericHymnPreviews.length >= 2;
          const hymnTitleByNumber = getHymnTitleByNumber(trimmed);
          const hymnMatch = findHymnByTitle(trimmed);
          const hasHymnCandidate = Boolean(hymnMatch || hymnTitleByNumber);
          const canForceNonHymn = Boolean(hymnMatch);
          const showDropdown = !isForcedNonHymn && hymnMatch && hymnMatch.numbers.length > 1 && !song.includes('(새찬송가');
          const songPptMatches = pptMatches[idx] ?? [];

          return (
            <div key={idx} className="mb-4">
              <div className="flex gap-2 items-center">
                <span style={{ color: 'var(--text-secondary)', width: '20px', fontSize: '13px', textAlign: 'right' }}>{idx + 1}.</span>
                <input
                  ref={(el) => { inputRefs.current[idx] = el; }}
                  type="text"
                  value={song}
                  onChange={(e) => onSongChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(e, idx)}
                  placeholder="찬양 제목 또는 번호"
                  style={{ flex: 1 }}
                />
                {!isForcedNonHymn && hasHymnCandidate && !showCombinedHymnPreview && (
                  <span style={{
                    fontStyle: 'italic',
                    color: '#94a3b8',
                    fontSize: '12px',
                    marginLeft: '4px',
                    whiteSpace: 'nowrap',
                    maxWidth: '120px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    ({hymnMatch ? hymnMatch.numbers[0] : hymnTitleByNumber})
                  </span>
                )}
                {canForceNonHymn && (
                  <button
                    onClick={() => onForceNonHymnChange(idx, !isForcedNonHymn)}
                    className={`btn ${isForcedNonHymn ? 'btn-primary' : 'btn-secondary'}`}
                    title={isForcedNonHymn ? '찬송가 자동 변환 다시 사용' : '이 곡은 찬송가가 아니게 처리'}
                    style={{ padding: '0 10px', minWidth: '86px', height: '40px', fontSize: '12px', whiteSpace: 'nowrap' }}
                  >
                    {isForcedNonHymn ? '찬송가 사용' : '찬송가 제외'}
                  </button>
                )}
                <button
                  onClick={() => handleAddClick(idx)}
                  className="btn btn-secondary"
                  title="이 줄 아래에 추가"
                  style={{ width: '40px', padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  +
                </button>
                <button
                  onClick={() => onRemoveSong(idx)}
                  className="btn btn-icon"
                  style={{ width: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  title="삭제"
                >
                  ✕
                </button>
              </div>
              {!isForcedNonHymn && showCombinedHymnPreview && (
                <div className="combined-hymn-preview">
                  {numericHymnPreviews.map((hymn, hymnIndex) => (
                    <div key={`${hymn.number}-${hymnIndex}`} className="combined-hymn-preview-item">
                      {hymnIndex + 1}. 새찬송가 {hymn.number}장 · {hymn.title}
                    </div>
                  ))}
                </div>
              )}
              {showDropdown && (
                <div style={{ marginTop: '8px', paddingLeft: '30px' }}>
                  <select
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val) {
                        onSongChange(idx, `${trimmed} (새찬송가 ${val}장)`);
                      }
                    }}
                    defaultValue=""
                    style={{ width: '100%', borderColor: '#f59e0b', color: '#f59e0b' }}
                  >
                    <option value="" disabled>⚠️ 중복된 찬양입니다. 장수를 선택해주세요.</option>
                    {hymnMatch!.numbers.map(num => (
                      <option key={num} value={num}>{num}장</option>
                    ))}
                  </select>
                </div>
              )}
              {trimmed && (
                <div className={`song-ppt-results ${songParts.length > 1 ? 'song-ppt-results-combined' : ''}`}>
                  {songParts.map((songPart, partIndex) => {
                    const pptMatch = songPptMatches[partIndex];
                    const hasMultiplePptOptions = (pptMatch?.options?.length ?? 0) > 1;
                    const openingKey = `${idx}:${partIndex}`;
                    const resultText = pptMatch?.message
                      || (pptFolderPath ? 'PPT 찾는 중...' : '찬양 PPT 폴더를 선택해주세요.');
                    const numberedResultText = songParts.length > 1
                      ? `${partIndex + 1}. ${resultText}`
                      : resultText;

                    return (
                      <div key={`${songPart}-${partIndex}`} className="song-ppt-part">
                        <div className={`song-ppt-match song-ppt-match-${pptMatch?.status ?? 'missing'}`}>
                          {pptMatch?.status === 'matched' && pptMatch.filePath ? (
                            <button
                              type="button"
                              className="song-ppt-link"
                              onClick={() => onOpenMatchedPowerPoint(idx, partIndex)}
                              disabled={openingPptKey === openingKey}
                              title={pptMatch.filePath}
                            >
                              {openingPptKey === openingKey ? '여는 중...' : numberedResultText}
                            </button>
                          ) : numberedResultText}
                        </div>
                        {hasMultiplePptOptions && (
                          <div className="song-ppt-choice">
                            <select
                              value={pptMatch?.filePath ?? ''}
                              onChange={(event) => onPptMatchSelect(idx, partIndex, event.target.value)}
                            >
                              <option value="" disabled>사용할 PPT를 선택해주세요.</option>
                              {pptMatch?.options?.map((option) => (
                                <option key={option.filePath} value={option.filePath}>{option.label}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
