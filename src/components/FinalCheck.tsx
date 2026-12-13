import React, { useState } from 'react';
import { CollapsibleSection } from './CollapsibleSection';

type CheckItem = {
  id: string;
  label: string;
  appliesTo?: 'sunday';
};

const CHECK_CATEGORIES: Array<{ title: string; items: CheckItem[] }> = [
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
}

export const FinalCheck: React.FC<FinalCheckProps> = ({ isSunday }) => {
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
              item.appliesTo === 'sunday' ? isSunday : true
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
