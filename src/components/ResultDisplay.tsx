import React, { useEffect, useState } from 'react';

interface ResultDisplayProps {
  date: Date;
  worshipType: string;
  titleResult: string;
  descriptionResult: string;
  onCopy: (text: string, label: string) => void;
  copyStatus: string;
  pptStatus: string;
  pptFolderPath: string;
  isOpeningWorshipPowerPoint: boolean;
  isOpeningSongPowerPoint: boolean;
  onOpenWorshipPowerPoint: () => void;
  onOpenSongPowerPoint: () => void;
}

const padTime = (value: number) => String(value).padStart(2, '0');

const CLOCK_OFFSET_STORAGE_KEY = 'worship-clock-offset-milliseconds';
const MAX_CLOCK_OFFSET_MILLISECONDS = 24 * 60 * 60 * 1000;

const clampClockOffset = (offsetMilliseconds: number) => Math.max(
  -MAX_CLOCK_OFFSET_MILLISECONDS,
  Math.min(MAX_CLOCK_OFFSET_MILLISECONDS, Math.round(offsetMilliseconds))
);

const readStoredClockOffset = () => {
  if (typeof window === 'undefined') return null;

  try {
    const storedOffset = window.localStorage.getItem(CLOCK_OFFSET_STORAGE_KEY);
    if (storedOffset === null) return null;

    const parsedOffset = Number(storedOffset);
    return Number.isFinite(parsedOffset) ? clampClockOffset(parsedOffset) : null;
  } catch {
    return null;
  }
};

const getClockTimeParts = (date: Date) => ({
  main: `${padTime(date.getHours())}:${padTime(date.getMinutes())}:${padTime(date.getSeconds())}`,
  milliseconds: String(date.getMilliseconds()).padStart(3, '0')
});

const formatOffset = (offsetMilliseconds: number) => {
  const absMilliseconds = Math.abs(offsetMilliseconds);
  const absSeconds = Math.floor(absMilliseconds / 1000);
  const remainingMilliseconds = absMilliseconds % 1000;
  const displayValue = remainingMilliseconds
    ? `${absSeconds}.${String(remainingMilliseconds).padStart(3, '0')}초`
    : `${absSeconds}초`;

  if (offsetMilliseconds > 0) return `디지털 시계가 컴퓨터보다 ${displayValue} 빠릅니다.`;
  if (offsetMilliseconds < 0) return `디지털 시계가 컴퓨터보다 ${displayValue} 느립니다.`;
  return '디지털 시계와 컴퓨터 시간이 일치합니다.';
};

const formatCountdown = (milliseconds: number) => {
  const totalSeconds = Math.ceil(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `예배 시작까지 ${minutes}분 ${seconds}초`;
};

export const ResultDisplay: React.FC<ResultDisplayProps> = ({
  date,
  worshipType,
  titleResult,
  descriptionResult,
  onCopy,
  copyStatus,
  pptStatus,
  pptFolderPath,
  isOpeningWorshipPowerPoint,
  isOpeningSongPowerPoint,
  onOpenWorshipPowerPoint,
  onOpenSongPowerPoint
}) => {
  const [showYoutubeInput, setShowYoutubeInput] = useState(false);
  const [youtubeLink, setYoutubeLink] = useState('');
  const [isBasicOnly, setIsBasicOnly] = useState(false);
  const [youtubeLinkError, setYoutubeLinkError] = useState('');
  const [showDvrReminder, setShowDvrReminder] = useState(false);
  const [isClockCalibrationActive, setIsClockCalibrationActive] = useState(false);
  const [clockOffsetMilliseconds, setClockOffsetMilliseconds] = useState(() => readStoredClockOffset() ?? 0);
  const [hasClockCalibration, setHasClockCalibration] = useState(() => readStoredClockOffset() !== null);
  const [showClockOffsetEditor, setShowClockOffsetEditor] = useState(false);
  const [clockOffsetInput, setClockOffsetInput] = useState(() => String(readStoredClockOffset() ?? 0));
  const [now, setNow] = useState(() => new Date());
  const [customWorshipTime, setCustomWorshipTime] = useState('');
  const [showWorshipTimeEditor, setShowWorshipTimeEditor] = useState(false);
  const [showWorshipClockFullScreen, setShowWorshipClockFullScreen] = useState(false);
  const [showClockMilliseconds, setShowClockMilliseconds] = useState(false);

  const isWednesdayWorship = worshipType.includes('수요');
  const isFridayWorship = worshipType.includes('금요');
  const isSundayWorship = worshipType.includes('주일');
  const defaultWorshipTime = isWednesdayWorship ? '20:00' : isFridayWorship ? '21:00' : '11:30';
  const worshipPptButtonLabel = isWednesdayWorship
    ? '수요 PPT 열기'
    : isFridayWorship
      ? '금요 PPT 열기'
      : isSundayWorship
        ? '주일 PPT 열기'
        : '예배 PPT 열기';
  const effectiveWorshipTime = customWorshipTime || defaultWorshipTime;
  const [worshipHour, worshipMinute] = effectiveWorshipTime.split(':').map(Number);
  const adjustedNow = new Date(now.getTime() + clockOffsetMilliseconds);
  const worshipStart = new Date(date.getFullYear(), date.getMonth(), date.getDate(), worshipHour, worshipMinute, 0, 0);
  const timeUntilWorship = worshipStart.getTime() - adjustedNow.getTime();

  useEffect(() => {
    setCustomWorshipTime('');
    setShowWorshipTimeEditor(false);
    setShowWorshipClockFullScreen(false);
    setShowClockOffsetEditor(false);
  }, [worshipType, date]);

  useEffect(() => {
    if (!showWorshipClockFullScreen) return;

    const previousBodyOverflow = document.body.style.overflow;
    const previousDocumentOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousDocumentOverflow;
    };
  }, [showWorshipClockFullScreen]);

  useEffect(() => {
    try {
      if (hasClockCalibration) {
        window.localStorage.setItem(CLOCK_OFFSET_STORAGE_KEY, String(clockOffsetMilliseconds));
      } else {
        window.localStorage.removeItem(CLOCK_OFFSET_STORAGE_KEY);
      }
    } catch {
      // The clock still works when browser storage is unavailable.
    }
  }, [clockOffsetMilliseconds, hasClockCalibration]);

  useEffect(() => {
    setClockOffsetInput(String(clockOffsetMilliseconds));
  }, [clockOffsetMilliseconds]);

  useEffect(() => {
    let timeoutId = 0;

    const scheduleNextTick = () => {
      setNow(new Date());

      if (showClockMilliseconds || isClockCalibrationActive) {
        timeoutId = window.setTimeout(scheduleNextTick, 50);
        return;
      }

      const adjustedTime = Date.now() + clockOffsetMilliseconds;
      const delayToNextSecond = 1000 - (adjustedTime % 1000);
      timeoutId = window.setTimeout(scheduleNextTick, delayToNextSecond + 5);
    };

    scheduleNextTick();

    return () => window.clearTimeout(timeoutId);
  }, [clockOffsetMilliseconds, isClockCalibrationActive, showClockMilliseconds]);

  useEffect(() => {
    if (!isClockCalibrationActive) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;

      event.preventDefault();

      const pressedAt = new Date();
      const nearestMinute = Math.round(pressedAt.getTime() / 60000) * 60000;
      const offsetMilliseconds = nearestMinute - pressedAt.getTime();

      setClockOffsetMilliseconds(offsetMilliseconds);
      setHasClockCalibration(true);
      setNow(pressedAt);
      setIsClockCalibrationActive(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isClockCalibrationActive]);

  const adjustClockOffset = (amount: number) => {
    setClockOffsetMilliseconds(prev => clampClockOffset(prev + amount));
    setHasClockCalibration(true);
  };

  const applyClockOffsetInput = () => {
    const trimmedOffset = clockOffsetInput.trim();
    if (!trimmedOffset) return;

    const parsedOffset = Number(trimmedOffset);
    if (!Number.isFinite(parsedOffset)) return;

    setClockOffsetMilliseconds(clampClockOffset(parsedOffset));
    setHasClockCalibration(true);
  };

  const handleClockOffsetInputChange = (value: string) => {
    if (value === '' || value === '-') {
      setClockOffsetInput(value);
      return;
    }

    const parsedOffset = Number(value);
    if (!Number.isFinite(parsedOffset)) return;

    setClockOffsetInput(String(clampClockOffset(parsedOffset)));
  };

  const resetClockOffset = () => {
    setClockOffsetMilliseconds(0);
    setHasClockCalibration(false);
    setClockOffsetInput('0');
  };

  const handleKakaoCopy = () => {
    if (!youtubeLink.trim()) {
      setYoutubeLinkError('유튜브 링크를 입력해주세요.');
      return;
    }

    // 유튜브 링크 전처리 (?feature=share 등 제거)
    const cleanLink = youtubeLink.split('?')[0];

    const month = date.getMonth() + 1;
    const day = date.getDate();

    const instruction = isBasicOnly ? "" : "\n(유튜브에서 목사님 성함을 검색하셔서 들어오실 수 있습니다.)";
    const kakaoMessage = `${cleanLink}\n\n${month}월 ${day}일 ${worshipType} 링크입니다.${instruction}`;

    onCopy(kakaoMessage, '카카오톡 공유 메시지');
    setShowYoutubeInput(false);
    setYoutubeLink('');
    setYoutubeLinkError('');
    setIsBasicOnly(false); // 초기화
    setShowDvrReminder(true);
  };

  return (
    <>
      <div className="result-tools-with-clock">
        <section className="glass-card result-tools-card">
          <div className="result-tool-groups">
            <div className="result-tool-group">
              <div className="result-tool-buttons result-tool-buttons-youtube">
                <button
                  onClick={() => onCopy(titleResult, '방송 제목')}
                  className="btn btn-primary"
                >
                  방송 제목 복사
                </button>

                <button
                  onClick={() => onCopy(descriptionResult, '방송 설명')}
                  className="btn btn-primary"
                >
                  방송 설명 복사
                </button>

                <button
                  onClick={() => {
                    setShowYoutubeInput(prev => !prev);
                    setYoutubeLinkError('');
                  }}
                  className="btn btn-primary"
                >
                  {showYoutubeInput ? '복사 취소' : '카톡 링크 복사'}
                </button>
              </div>
            </div>

            <div className="result-tool-group result-tool-group-ppt">
              <div className="result-tool-buttons result-tool-buttons-ppt">
                <button
                  onClick={onOpenWorshipPowerPoint}
                  className="btn btn-secondary"
                  disabled={isOpeningWorshipPowerPoint}
                  title={`${worshipType} 생방송자막 PPT 열기`}
                >
                  {isOpeningWorshipPowerPoint ? '여는 중...' : worshipPptButtonLabel}
                </button>
                <button
                  onClick={onOpenSongPowerPoint}
                  className="btn btn-secondary"
                  disabled={isOpeningSongPowerPoint}
                  title={pptFolderPath || '처음 실행할 때 찬양 PPT 폴더를 선택합니다.'}
                >
                  {isOpeningSongPowerPoint ? '여는 중...' : '찬양 PPT 열기'}
                </button>
              </div>
              {pptStatus && <div className="song-ppt-status result-ppt-status">{pptStatus}</div>}
            </div>
          </div>

      {showYoutubeInput && (
        <div style={{ marginTop: '16px', padding: '16px', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
          <div className="flex justify-between items-center mb-2">
            <label className="input-label" style={{ marginBottom: 0 }}>유튜브 링크 입력</label>
            <label className="flex items-center cursor-pointer text-xs" style={{ color: '#64748b' }}>
              <input
                type="checkbox"
                checked={isBasicOnly}
                onChange={(e) => setIsBasicOnly(e.target.checked)}
                style={{ width: 'auto', marginRight: '6px' }}
              />
              기본 정보만 보내기
            </label>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={youtubeLink}
              onChange={(e) => {
                setYoutubeLink(e.target.value);
                setYoutubeLinkError('');
              }}
              placeholder="https://youtu.be/..."
              style={{ flex: 1 }}
              onKeyDown={(e) => e.key === 'Enter' && handleKakaoCopy()}
            />
            <button
              onClick={handleKakaoCopy}
              className="btn btn-primary"
              style={{ padding: '10px 16px' }}
            >
              완료
            </button>
          </div>
          {youtubeLinkError && (
            <div style={{ marginTop: '10px', color: '#fca5a5', fontSize: '12px', fontWeight: 700 }}>
              {youtubeLinkError}
            </div>
          )}
        </div>
      )}

      {copyStatus && (
        <div style={{ marginTop: '12px', padding: '10px', backgroundColor: 'rgba(16, 185, 129, 0.2)', color: '#34d399', borderRadius: '8px', textAlign: 'center', fontWeight: '600', fontSize: '13px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
          {copyStatus}
        </div>
      )}

      {showDvrReminder && (
        <div style={{ marginTop: '12px', padding: '10px 12px', backgroundColor: 'rgba(239, 68, 68, 0.16)', color: '#fca5a5', borderRadius: '8px', fontWeight: '700', fontSize: '13px', border: '1px solid rgba(239, 68, 68, 0.35)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <span>DVR 해제하셨나요?</span>
          <button
            onClick={() => setShowDvrReminder(false)}
            className="btn"
            style={{ padding: '6px 12px', backgroundColor: '#ef4444', color: '#ffffff', fontSize: '12px' }}
          >
            예
          </button>
        </div>
      )}

        </section>

        <div className="worship-clock-launch-row">
          <button
            type="button"
            onClick={() => setShowWorshipClockFullScreen(true)}
            className="worship-clock-launch"
            title="시계 보기"
            aria-label="시계 보기"
          >
            🕒
          </button>
        </div>
      </div>

      {showWorshipClockFullScreen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, minHeight: '100vh', background: '#020617', color: '#f8fafc', display: 'flex', flexDirection: 'column', padding: '32px', boxSizing: 'border-box' }}>
          <div className="flex justify-between items-start" style={{ marginBottom: '24px', gap: '16px' }}>
            <div>
              <div style={{ color: '#94a3b8', fontSize: '18px', fontWeight: 700, marginBottom: '8px' }}>예배당 디지털 시계</div>
              <div style={{ color: '#38bdf8', fontSize: '16px', fontWeight: 700 }}>{worshipType}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '10px' }}>
              <div className="flex gap-2 items-center justify-end">
                <button
                  onClick={() => setShowWorshipTimeEditor(prev => !prev)}
                  className="btn btn-secondary"
                  style={{ padding: '12px 18px', fontSize: '15px' }}
                >
                  {showWorshipTimeEditor ? '수정 닫기' : '시작 시간 수정'}
                </button>
                <button
                  onClick={() => {
                    setShowWorshipClockFullScreen(false);
                    setIsClockCalibrationActive(false);
                    setShowClockOffsetEditor(false);
                  }}
                  className="btn btn-secondary"
                  style={{ padding: '12px 18px', fontSize: '15px' }}
                >
                  닫기
                </button>
              </div>

              {showWorshipTimeEditor && (
                <div className="flex gap-2 items-center justify-end flex-wrap" style={{ padding: '10px 12px', backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px' }}>
                  <label className="input-label" style={{ marginBottom: 0, whiteSpace: 'nowrap', fontSize: '15px' }}>예배 시작</label>
                  <input
                    type="time"
                    value={effectiveWorshipTime}
                    onChange={(e) => setCustomWorshipTime(e.target.value)}
                    style={{ width: '150px', padding: '10px 12px', fontSize: '18px' }}
                  />
                  {customWorshipTime && (
                    <button
                      onClick={() => setCustomWorshipTime('')}
                      className="btn btn-secondary"
                      style={{ padding: '10px 12px', fontSize: '14px' }}
                    >
                      기본값
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div style={{ flex: 1, display: 'flex', flexDirection: 'column-reverse', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: '28px' }}>
            <div style={{ lineHeight: 0.9, fontWeight: 900, letterSpacing: '0.04em', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', justifyContent: 'center', width: '100%' }}>
              {(() => {
                const clockTime = getClockTimeParts(adjustedNow);

                return (
                  <>
                    <span style={{ fontSize: 'clamp(84px, 15vw, 220px)', display: 'inline-block', width: '8ch', textAlign: 'center' }}>{clockTime.main}</span>
                    {showClockMilliseconds && (
                      <span style={{ fontSize: 'clamp(36px, 6vw, 88px)', width: '4ch', textAlign: 'left', color: '#cbd5e1' }}>
                        .{clockTime.milliseconds}
                      </span>
                    )}
                  </>
                );
              })()}
            </div>

            {timeUntilWorship > 0 && (
              <div style={{ color: '#e2e8f0', fontWeight: 900, fontSize: 'clamp(34px, 5vw, 72px)' }}>
                {formatCountdown(timeUntilWorship)}
              </div>
            )}

            <div className="flex gap-2 flex-wrap justify-center" style={{ maxWidth: '760px' }}>
              <button
                onClick={() => setIsClockCalibrationActive(prev => !prev)}
                className={`btn ${isClockCalibrationActive ? 'btn-danger' : 'btn-secondary'}`}
                style={{ padding: '14px 20px', fontSize: '16px' }}
              >
                {isClockCalibrationActive ? '측정 중' : '오차 측정'}
              </button>
              <button
                onClick={() => setShowClockMilliseconds(prev => !prev)}
                className={`btn ${showClockMilliseconds ? 'btn-primary' : 'btn-secondary'}`}
                title={showClockMilliseconds ? '밀리초 숨기기' : '밀리초 보기'}
                style={{ padding: '14px 20px', fontSize: '16px' }}
              >
                {showClockMilliseconds ? 'ms 숨김' : 'ms 보기'}
              </button>
              <button
                onClick={() => setShowClockOffsetEditor(prev => !prev)}
                className={`btn ${showClockOffsetEditor ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '14px 20px', fontSize: '16px' }}
              >
                {showClockOffsetEditor ? '오차 수정 닫기' : '오차 수정'}
              </button>
            </div>

            <div style={{ color: isClockCalibrationActive ? '#fbbf24' : '#94a3b8', fontSize: '18px', lineHeight: 1.5, minHeight: '40px' }}>
              {isClockCalibrationActive
                ? '뒤 시계의 분이 바뀌는 순간 스페이스바를 누르세요.'
                : hasClockCalibration
                  ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                      <span>{formatOffset(clockOffsetMilliseconds)}</span>
                    </div>
                  )
                  : '오차 측정 전입니다.'}

              {showClockOffsetEditor && !isClockCalibrationActive && (
                <div style={{ marginTop: '14px', padding: '14px', width: 'min(460px, calc(100vw - 64px))', boxSizing: 'border-box', backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px', width: '100%' }}>
                    {[
                      { label: '1분', amount: 60000 },
                      { label: '1초', amount: 1000 },
                      { label: '100ms', amount: 100 },
                      { label: '1ms', amount: 1 }
                    ].map(({ label, amount }) => (
                      <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <button
                          onClick={() => adjustClockOffset(-amount)}
                          className="btn btn-secondary"
                          style={{ padding: '8px', fontSize: '14px', width: '100%', minWidth: 0, height: '38px', boxSizing: 'border-box' }}
                        >
                          {label} -
                        </button>
                        <button
                          onClick={() => adjustClockOffset(amount)}
                          className="btn btn-secondary"
                          style={{ padding: '8px', fontSize: '14px', width: '100%', minWidth: 0, height: '38px', boxSizing: 'border-box' }}
                        >
                          {label} +
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2 items-center justify-center flex-wrap">
                    <label htmlFor="clock-offset-input" style={{ color: '#cbd5e1', fontSize: '14px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      직접 입력 (ms)
                    </label>
                    <input
                      id="clock-offset-input"
                      type="number"
                      step="1"
                      min={-MAX_CLOCK_OFFSET_MILLISECONDS}
                      max={MAX_CLOCK_OFFSET_MILLISECONDS}
                      value={clockOffsetInput}
                      onChange={(event) => handleClockOffsetInputChange(event.target.value)}
                      onKeyDown={(event) => event.key === 'Enter' && applyClockOffsetInput()}
                      style={{ width: '150px', padding: '8px 10px', fontSize: '15px' }}
                    />
                    <button
                      onClick={applyClockOffsetInput}
                      className="btn btn-primary"
                      style={{ padding: '8px 14px', fontSize: '14px' }}
                    >
                      적용
                    </button>
                    <button
                      onClick={resetClockOffset}
                      className="btn btn-secondary"
                      style={{ padding: '8px 14px', fontSize: '14px' }}
                    >
                      초기화
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
