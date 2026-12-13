import React, { useState } from 'react';
import { CollapsibleSection } from './CollapsibleSection';

interface ResultDisplayProps {
  date: Date;
  worshipType: string;
  titleResult: string;
  descriptionResult: string;
  onCopy: (text: string, label: string) => void;
  copyStatus: string;
}

export const ResultDisplay: React.FC<ResultDisplayProps> = ({
  date,
  worshipType,
  titleResult,
  descriptionResult,
  onCopy,
  copyStatus
}) => {
  const [showYoutubeInput, setShowYoutubeInput] = useState(false);
  const [youtubeLink, setYoutubeLink] = useState('');
  const [isBasicOnly, setIsBasicOnly] = useState(false);
  const [youtubeLinkError, setYoutubeLinkError] = useState('');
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
  };

  return (
    <>
      <div className="result-tools">
        <CollapsibleSection title="방송 도구" className="result-tools-card">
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

        </CollapsibleSection>
      </div>
    </>
  );
};
