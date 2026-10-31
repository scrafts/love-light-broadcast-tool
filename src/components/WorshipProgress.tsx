import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PowerPointContent, PowerPointState } from '../types/electron';
import { CollapsibleSection } from './CollapsibleSection';
import { analyzePowerPointContent, getNextLyrics, getPassageButtonGroups, shouldShowPassages } from '../utils/powerpointContent';

type ProgressAction = 'select' | 'status' | 'content' | 'section' | 'slide';

interface WorshipProgressProps {
  isActive: boolean;
  filePath: string;
  onFilePathChange: (filePath: string) => void;
}

export const WorshipProgress: React.FC<WorshipProgressProps> = ({ isActive, filePath, onFilePathChange }) => {
  const [snapshot, setSnapshot] = useState<PowerPointState | null>(null);
  const [error, setError] = useState('');
  const [busyAction, setBusyAction] = useState<ProgressAction | null>(null);
  const [pollVersion, setPollVersion] = useState(0);
  const [catalog, setCatalog] = useState<{ filePath: string; content: PowerPointContent } | null>(null);
  const [watchConnected, setWatchConnected] = useState(false);
  const catalogPathRef = useRef('');
  const contentSlideCountRef = useRef(0);
  const entryVersionRef = useRef(0);
  const refreshedEntryVersionRef = useRef(-1);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const operationRef = useRef<Promise<boolean | undefined> | null>(null);
  const manualOperationRef = useRef(false);
  const filePathRef = useRef(filePath);
  filePathRef.current = filePath;

  const state = snapshot?.filePath === filePath ? snapshot : null;
  const isBusy = busyAction !== null;
  const isDesktop = Boolean(window.electronAPI?.controlPowerPoint);
  const sections = state?.sections ?? [];
  const sectionSignature = JSON.stringify(sections);
  const analysis = useMemo(() => catalog?.filePath === filePath
    ? analyzePowerPointContent(catalog.content, sections) : null, [catalog, filePath, sectionSignature]);
  const nextLyrics = state && analysis ? getNextLyrics(analysis, sections, state.currentSlide) : null;
  const passageGroups = useMemo(() => analysis ? getPassageButtonGroups(analysis) : [], [analysis]);
  const showPassages = state ? shouldShowPassages(sections, state.currentSlide) : false;
  const currentSlideId = state?.currentSlideId ?? analysis?.slides.find((slide) => slide.index === state?.currentSlide)?.id;

  const execute = useCallback(async (
    action: ProgressAction,
    target?: { sectionId?: string; slideId?: number },
    quiet = false,
  ): Promise<boolean | undefined> => {
    const api = window.electronAPI;
    if (!api?.controlPowerPoint) return undefined;
    const isBackground = quiet && (action === 'status' || action === 'content');
    if (isBackground ? operationRef.current !== null : manualOperationRef.current) return undefined;
    if (!isBackground) {
      manualOperationRef.current = true;
      setBusyAction(action);
    }
    const previousOperation = operationRef.current;
    const requestedPath = filePathRef.current;

    const operation = (async (): Promise<boolean | undefined> => {
      let requestPath = requestedPath;
      try {
        // Keep controls available during polling, but send a clicked command only
        // after the existing query finishes so the click is never silently dropped.
        if (previousOperation) await previousOperation;
        if (action !== 'select' && filePathRef.current !== requestPath) return undefined;
        if (action === 'select') {
          const selectedPath = await api.selectPowerPointFile();
          if (!selectedPath) return undefined;
          requestPath = selectedPath;
          filePathRef.current = selectedPath;
          onFilePathChange(selectedPath);
          setSnapshot(null);
          setCatalog(null);
          catalogPathRef.current = '';
          contentSlideCountRef.current = 0;
        }
        if (!requestPath) return undefined;

        const requestEntryVersion = entryVersionRef.current;
        const result = await api.controlPowerPoint({
          filePath: requestPath,
          action: action === 'select' ? 'open' : action,
          ...target,
        });
        // A preparation action may have selected another deck while this request ran.
        if (filePathRef.current !== requestPath) return undefined;
        if (!result.success || !result.state) {
          setSnapshot(null);
          setError(result.message || 'PPT의 상태를 확인하지 못했습니다.');
          return false;
        }
        const { content, ...nextState } = result.state;
        if (content) {
          catalogPathRef.current = requestPath;
          contentSlideCountRef.current = content.slides.length;
          refreshedEntryVersionRef.current = requestEntryVersion;
          setCatalog({ filePath: requestPath, content });
        }
        setSnapshot((previous) => (
          previous?.filePath === nextState.filePath
          && previous.currentSlide === nextState.currentSlide
          && previous.slideCount === nextState.slideCount
          && previous.isSlideShow === nextState.isSlideShow
          && previous.currentSlideId === nextState.currentSlideId
          && (previous.sections?.length ?? 0) === (nextState.sections?.length ?? 0)
          && (previous.sections ?? []).every((section, index) => {
            const nextSection = nextState.sections[index];
            return section.id === nextSection.id && section.name === nextSection.name
              && section.firstSlide === nextSection.firstSlide && section.slideCount === nextSection.slideCount
              && section.hasVisibleSlides === nextSection.hasVisibleSlides;
          })
            ? previous
            : nextState
        ));
        setError('');
        if (!isBackground) setPollVersion((version) => version + 1);
        return true;
      } catch (cause) {
        if (filePathRef.current === requestPath) {
          setSnapshot(null);
          setError(cause instanceof Error ? cause.message : 'PPT에 연결하지 못했습니다. 다시 시도해주세요.');
        }
        return false;
      }
    })();
    operationRef.current = operation;
    try {
      return await operation;
    } finally {
      if (operationRef.current === operation) operationRef.current = null;
      if (!isBackground) {
        manualOperationRef.current = false;
        setBusyAction(null);
      }
    }
  }, [onFilePathChange]);

  useEffect(() => {
    if (isActive) entryVersionRef.current += 1;
  }, [isActive]);

  useEffect(() => {
    const api = window.electronAPI;
    setWatchConnected(false);
    if (!isActive || !filePath || !api?.watchPowerPoint || !api.onPowerPointPosition) return;
    let cancelled = false;
    const unsubscribe = api.onPowerPointPosition((position) => {
      if (cancelled || position.filePath !== filePath) return;
      if (position.error) {
        setWatchConnected(false);
        if (position.error === 'NOT_OPEN') {
          setSnapshot(null);
          setError('선택한 PPT가 닫혀 있습니다. PPT를 다시 선택해 열어주세요.');
        }
        return;
      }
      setWatchConnected(true);
      if (!snapshotRef.current || snapshotRef.current.filePath !== filePath) {
        void execute('content', undefined, true);
        return;
      }
      setSnapshot((previous) => {
        if (!previous || previous.filePath !== filePath) return previous;
        if (previous.currentSlide === position.currentSlide && previous.currentSlideId === position.currentSlideId
          && previous.slideCount === position.slideCount && previous.isSlideShow === position.isSlideShow) return previous;
        return { ...previous, currentSlide: position.currentSlide!, currentSlideId: position.currentSlideId,
          slideCount: position.slideCount!, isSlideShow: position.isSlideShow! };
      });
      if (catalogPathRef.current === filePath && contentSlideCountRef.current !== position.slideCount) {
        void execute('content', undefined, true);
      }
    });
    api.watchPowerPoint(filePath).catch(() => { if (!cancelled) setWatchConnected(false); });
    return () => {
      cancelled = true;
      unsubscribe();
      void api.watchPowerPoint(null).catch(() => {});
    };
  }, [isActive, filePath, execute]);

  useEffect(() => {
    if (!isActive || !filePath || !isDesktop) return;
    let cancelled = false;
    let timeoutId: number;
    const scheduleNextRefresh = () => {
      if (!cancelled) timeoutId = window.setTimeout(refresh, watchConnected ? 10000 : 2000);
    };
    const refresh = async () => {
      // Re-entering during an existing command must not lose the requested read.
      // A read started before this entry cannot satisfy the new entry's refresh.
      if (refreshedEntryVersionRef.current !== entryVersionRef.current && operationRef.current) {
        const result = await operationRef.current;
        if (cancelled || result === false) return;
        if (refreshedEntryVersionRef.current === entryVersionRef.current) {
          scheduleNextRefresh();
          return;
        }
      }
      const needsContent = refreshedEntryVersionRef.current !== entryVersionRef.current
        || catalogPathRef.current !== filePath
        || contentSlideCountRef.current !== snapshotRef.current?.slideCount;
      const result = await execute(needsContent ? 'content' : 'status', undefined, true);
      // Stop on failure; manual refresh or reselecting a deck reconnects explicitly.
      if (result !== false) scheduleNextRefresh();
    };
    // A successful command already returned fresh state. Do not immediately
    // launch another script just because the metadata timer was restarted.
    if (refreshedEntryVersionRef.current === entryVersionRef.current
      && catalogPathRef.current === filePath && snapshotRef.current) {
      scheduleNextRefresh();
    } else {
      void refresh();
    }
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [isActive, filePath, isDesktop, pollVersion, execute, watchConnected]);

  const fileName = filePath.split(/[\\/]/).pop();

  return (
    <div className="worship-progress">
      <section aria-label="진행할 PPT">
        <div className="progress-file" title={filePath || undefined}>
          <strong>{fileName || '선택한 PPT가 없습니다.'}</strong>
          <button type="button" className="btn btn-primary" disabled={!isDesktop || isBusy}
            onClick={() => void execute('select')}>
            {busyAction === 'select' ? 'PPT 여는 중…' : 'PPT 선택'}
          </button>
        </div>
        {!isDesktop && <p className="progress-notice">PPT 제어는 Microsoft PowerPoint가 설치된 Windows용 프로그램에서 사용할 수 있습니다.</p>}
        {error && <p className="progress-error" role="alert">{error}</p>}
      </section>

      <CollapsibleSection title="구역 이동">
        <div className="progress-section-buttons" role="group" aria-label="이동할 구역">
          {sections.map((section) => {
            const isCurrent = Boolean(state && section.firstSlide !== null
              && state.currentSlide >= section.firstSlide && state.currentSlide < section.firstSlide + section.slideCount);
            return (
              <button key={section.id} type="button"
                className={`btn btn-secondary progress-section-button${isCurrent ? ' is-current' : ''}`}
                aria-current={isCurrent ? 'location' : undefined}
                disabled={isBusy || !section.hasVisibleSlides}
                title={section.firstSlide === null ? '슬라이드가 없는 구역입니다.'
                  : !section.hasVisibleSlides ? '모든 슬라이드가 숨겨진 구역입니다.' : undefined}
                onClick={() => void execute('section', { sectionId: section.id })}>
                {section.name || '이름 없는 구역'}
              </button>
            );
          })}
          {sections.length === 0 && <span className="progress-sections-empty">
            {state ? '등록된 구역이 없습니다.' : 'PPT를 선택해주세요.'}
          </span>}
        </div>
      </CollapsibleSection>
      {state && nextLyrics && (
        <CollapsibleSection title={nextLyrics.isTitle ? '다음 제목' : '다음 가사'}>
          <div className="next-lyrics" aria-live="polite">
            {nextLyrics.text || '다음 슬라이드에 가사가 없습니다.'}
          </div>
        </CollapsibleSection>
      )}
      {state && passageGroups.length > 0 && (
        <div hidden={!showPassages}>
        <CollapsibleSection title="성경 본문">
          <div className="passage-groups">
            {passageGroups.map((group) => (
              <details key={group.key} className="passage-group" open>
                <summary>{group.title}</summary>
                <div className={`verse-buttons${group.compact ? ' verse-buttons-compact' : ''}`} role="group" aria-label={group.title}>
                  {group.buttons.map((verse) => {
                    const isCurrent = currentSlideId !== undefined && verse.slideIds.includes(currentSlideId);
                    return <button key={verse.key} type="button"
                      className={`btn btn-secondary verse-button${isCurrent ? ' is-current' : ''}`}
                      aria-label={group.compact ? `${verse.verse}절` : undefined}
                      aria-current={isCurrent ? 'location' : undefined} disabled={isBusy}
                      title={`${verse.label}\n${verse.text}`} onClick={() => void execute('slide', { slideId: verse.slideIds[0] })}>
                      {verse.label}
                    </button>;
                  })}
                </div>
              </details>
            ))}
          </div>
        </CollapsibleSection>
        </div>
      )}
      <div className="progress-footer">
        <button type="button" className={`progress-refresh${busyAction === 'content' ? ' is-refreshing' : ''}`}
          title="PPT 상태 새로고침" aria-label="PPT 상태 새로고침"
          disabled={!isDesktop || !filePath || isBusy} onClick={() => void execute('content')}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 7v5h-5M4 17v-5h5" />
            <path d="M6.1 7a7 7 0 0 1 11.6-1L20 12M4 12l2.3 6A7 7 0 0 0 17.9 17" />
          </svg>
        </button>
      </div>
    </div>
  );
};
