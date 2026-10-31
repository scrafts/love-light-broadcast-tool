import React, { useState } from 'react';
import { CollapsibleSection } from './CollapsibleSection';

type CheckItem = {
  id: string;
  label: string;
  appliesTo?: 'sunday' | 'friday-or-sunday';
};

const CHECK_CATEGORIES: Array<{ title: string; items: CheckItem[] }> = [
  {
    title: 'PPT',
    items: [
      { id: 'ppt-songs', label: '찬양을 모두 넣었나요?' },
      { id: 'ppt-song-order', label: '찬양 순서가 맞나요?' },
      { id: 'ppt-song-titles', label: '간주와 후주 슬라이드에 찬양 제목을 넣었나요?' },
      { id: 'ppt-sermon-title', label: '말씀 제목과 성경 주소를 수정했나요?' },
      { id: 'ppt-passage', label: '성경 본문을 정확하게 넣었나요?' },
      { id: 'ppt-passage-typos', label: '성경 본문에 오타가 없나요?' },
      { id: 'ppt-passage-continued', label: '긴 본문에 (계속)을 표시했나요?' },
      { id: 'ppt-bulletin-passage', label: '주보에 있는 성경 본문을 넣었나요?', appliesTo: 'sunday' },
      { id: 'ppt-extra-passages', label: '본문 범위 밖의 말씀도 넣었나요?' },
      { id: 'ppt-closing-song', label: '설교 후 찬양을 넣었나요?', appliesTo: 'friday-or-sunday' },
    ],
  },
  {
    title: '방송',
    items: [
      { id: 'broadcast-title-description', label: '유튜브 방송 제목과 설명이 정확한가요?' },
      { id: 'broadcast-thumbnail', label: '썸네일을 등록했나요?' },
      { id: 'broadcast-visibility', label: '공개 범위를 공개로 설정했나요?' },
      { id: 'broadcast-dvr', label: 'DVR 기능을 껐나요?' },
      { id: 'broadcast-youtube-started', label: '유튜브 방송을 시작했나요?' },
      { id: 'broadcast-link-shared', label: '카카오톡방에 방송 링크를 공유했나요?' },
      { id: 'broadcast-camera-on', label: '카메라를 켰나요?' },
      { id: 'broadcast-camera-centered', label: '카메라 화면의 중앙을 맞췄나요?', appliesTo: 'sunday' },
      { id: 'broadcast-obs-started', label: 'OBS 방송을 시작했나요?' },
      { id: 'broadcast-obs-recording-off', label: 'OBS 녹화를 껐나요?' },
    ],
  },
];

interface FinalCheckProps {
  isSunday: boolean;
  isFriday: boolean;
}

export const FinalCheck: React.FC<FinalCheckProps> = ({ isSunday, isFriday }) => {
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  return (
    <div className="final-check-categories">
      <div className="final-check-toolbar">
        <button type="button" className="btn btn-secondary" onClick={() => setCheckedItems({})}>
          초기화
        </button>
      </div>
      {CHECK_CATEGORIES.map((category) => (
        <CollapsibleSection key={category.title} title={category.title}>
          <div className="final-check-list">
            {category.items.filter((item) => (
              item.appliesTo === 'sunday' ? isSunday
                : item.appliesTo === 'friday-or-sunday' ? isFriday || isSunday : true
            )).map((item) => {
              const isChecked = checkedItems[item.id] ?? false;
              return (
                <label key={item.id} className={`final-check-item${isChecked ? ' is-checked' : ''}`}>
                  <input type="checkbox" checked={isChecked}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setCheckedItems((previous) => ({ ...previous, [item.id]: checked }));
                    }} />
                  <span className="final-check-label">{item.label}</span>
                  <span className="final-check-status" aria-hidden="true">{isChecked ? '확인 완료' : '미확인'}</span>
                </label>
              );
            })}
          </div>
        </CollapsibleSection>
      ))}
    </div>
  );
};
