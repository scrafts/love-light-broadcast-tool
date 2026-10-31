import { spawn } from 'child_process';
import * as path from 'path';

export const powerPointControlActions = ['open', 'status', 'content', 'start', 'previous', 'next', 'goto', 'slide', 'section', 'end'] as const;
export type PowerPointControlAction = typeof powerPointControlActions[number];

export type PowerPointControlRequest = {
    filePath: string;
    action: PowerPointControlAction;
    slideIndex?: number;
    sectionId?: string;
    slideId?: number;
};

export type PowerPointSection = {
    id: string;
    name: string;
    firstSlide: number | null;
    slideCount: number;
    hasVisibleSlides: boolean;
};

export type PowerPointState = {
    filePath: string;
    currentSlide: number;
    slideCount: number;
    isSlideShow: boolean;
    sections: PowerPointSection[];
    currentSlideId?: number;
    content?: { slides: Array<{ id: number; index: number; hidden: boolean; shapes: Array<{
        name: string; text: string; left: number; top: number; width: number; height: number;
    }> }> };
};

const isSectionId = (value: unknown): value is string => typeof value === 'string'
    && /^\{[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\}$/i.test(value);

const controlErrors: Record<string, string> = {
    INVALID_ARGUMENTS: 'PPT 제어 요청이 올바르지 않습니다.',
    CREATE_POWERPOINT: 'Microsoft PowerPoint를 실행하지 못했습니다. 설치 여부를 확인해주세요.',
    NOT_RUNNING: 'PowerPoint가 실행 중이 아닙니다. PPT를 다시 선택해 열어주세요.',
    NOT_OPEN: '선택한 PPT가 닫혀 있습니다. PPT를 다시 선택해 열어주세요.',
    OPEN_FILE: 'PPT를 열지 못했습니다. 파일 상태를 확인해주세요.',
    EMPTY_PRESENTATION: '슬라이드가 없는 PPT는 제어할 수 없습니다.',
    READ_STATE: 'PPT 상태를 읽지 못했습니다. PowerPoint에서 대화상자가 열려 있는지 확인해주세요.',
    READ_SECTIONS: 'PPT 구역 정보를 읽지 못했습니다. 상태를 새로고침해주세요.',
    MISSING_SECTION: '선택한 구역이 삭제되었거나 변경되었습니다. 상태를 새로고침하고 다시 선택해주세요.',
    EMPTY_SECTION: '선택한 구역에는 슬라이드가 없습니다.',
    HIDDEN_SECTION: '선택한 구역의 모든 슬라이드가 숨겨져 있습니다.',
    INVALID_SLIDE: '이 PPT에 없는 슬라이드 번호입니다.',
    MISSING_SLIDE: '연결된 슬라이드가 삭제되었거나 변경되었습니다. 새로고침 후 다시 선택해주세요.',
    READ_CONTENT: 'PPT 내용을 읽지 못했습니다. PowerPoint의 대화상자를 닫고 새로고침해주세요.',
    CONTROL_FAILED: 'PPT를 제어하지 못했습니다. PowerPoint에서 대화상자가 열려 있는지 확인해주세요.',
};

export const validatePowerPointControlRequest = (value: unknown): PowerPointControlRequest => {
    const request = value as Partial<PowerPointControlRequest> | null;
    if (!request || typeof request.filePath !== 'string'
        || !path.isAbsolute(request.filePath)
        || !['.ppt', '.pptx', '.pptm'].includes(path.extname(request.filePath).toLowerCase())
        || path.basename(request.filePath).startsWith('~$')
        || !powerPointControlActions.includes(request.action as PowerPointControlAction)) {
        throw new Error('올바른 PPT 파일과 제어 동작을 선택해주세요.');
    }
    if (request.action === 'goto' && (typeof request.slideIndex !== 'number'
        || !Number.isSafeInteger(request.slideIndex) || request.slideIndex < 1)) {
        throw new Error('이동할 슬라이드 번호를 1 이상의 정수로 입력해주세요.');
    }
    if (request.action === 'section' && !isSectionId(request.sectionId)) {
        throw new Error('이동할 PPT 구역을 선택해주세요.');
    }
    if (request.action === 'slide' && (typeof request.slideId !== 'number'
        || !Number.isSafeInteger(request.slideId) || request.slideId < 1 || request.slideId > 2147483647)) {
        throw new Error('이동할 본문 슬라이드를 선택해주세요.');
    }
    return request as PowerPointControlRequest;
};

export const parsePowerPointState = (stdout: string, filePath: string): PowerPointState => {
    const marker = stdout.split(/\r?\n/).find((line) => line.startsWith('__LLBT_STATE__|'));
    const parts = marker?.split('|');
    const currentSlide = Number(parts?.[1]);
    const slideCount = Number(parts?.[2]);
    if (parts?.length !== 4 || !Number.isSafeInteger(currentSlide) || !Number.isSafeInteger(slideCount)
        || slideCount < 0 || (slideCount === 0 ? currentSlide !== 0 || parts[3] !== '0' : currentSlide < 1 || slideCount < currentSlide)
        || !['0', '1'].includes(parts[3])) {
        throw new Error('PPT의 현재 슬라이드 정보를 확인하지 못했습니다. 상태를 새로고침해주세요.');
    }
    const lines = stdout.split(/\r?\n/);
    const sectionHeader = lines.find((line) => line.startsWith('__LLBT_SECTIONS__|'));
    const sectionLines = lines.filter((line) => line.startsWith('__LLBT_SECTION__|'));
    const sectionCount = sectionHeader ? Number(sectionHeader.split('|')[1]) : 0;
    const invalidSections = () => new Error(controlErrors.READ_SECTIONS);
    if (!Number.isSafeInteger(sectionCount) || sectionCount < 0 || sectionCount !== sectionLines.length) {
        throw invalidSections();
    }
    const ids = new Set<string>();
    const sections = sectionLines.map((line): PowerPointSection => {
        const values = line.split('|');
        const [, id, first, count, encodedName, visible] = values;
        const firstSlide = Number(first);
        const countOfSlides = Number(count);
        if (values.length !== 6 || !isSectionId(id) || ids.has(id) || !['0', '1'].includes(visible)
            || (countOfSlides === 0 && visible !== '0')
            || !Number.isSafeInteger(firstSlide) || !Number.isSafeInteger(countOfSlides) || countOfSlides < 0
            || (countOfSlides === 0 ? firstSlide !== -1 : firstSlide < 1 || firstSlide + countOfSlides - 1 > slideCount)
            || !/^(?:[0-9a-f]{4})*$/i.test(encodedName)) {
            throw invalidSections();
        }
        ids.add(id);
        const name = encodedName.replace(/[0-9a-f]{4}/gi, (unit) => String.fromCharCode(parseInt(unit, 16)));
        return { id, name, firstSlide: countOfSlides === 0 ? null : firstSlide, slideCount: countOfSlides,
            hasVisibleSlides: visible === '1' };
    });
    const state: PowerPointState = { filePath, currentSlide, slideCount, isSlideShow: parts[3] === '1', sections };
    const idLine = lines.find((line) => line.startsWith('__LLBT_CURRENT_ID__|'));
    if (idLine) {
        state.currentSlideId = Number(idLine.split('|')[1]);
        if (!Number.isSafeInteger(state.currentSlideId) || state.currentSlideId < 1) throw new Error(controlErrors.READ_STATE);
    }
    const slideHeader = lines.find((line) => line.startsWith('__LLBT_SLIDES__|'));
    if (slideHeader) {
        const declaredCount = Number(slideHeader.split('|')[1]);
        const slides: NonNullable<PowerPointState['content']>['slides'] = [];
        const slideIds = new Set<number>();
        const decode = (value: string) => {
            if (!/^(?:[0-9a-f]{4})*$/i.test(value)) throw new Error(controlErrors.READ_CONTENT);
            return value.replace(/[0-9a-f]{4}/gi, (unit) => String.fromCharCode(parseInt(unit, 16)));
        };
        for (const line of lines) {
            if (line.startsWith('__LLBT_SLIDE__|')) {
                const values = line.split('|');
                const index = Number(values[1]);
                const id = Number(values[2]);
                if (values.length !== 4 || index !== slides.length + 1 || !Number.isSafeInteger(id)
                    || id < 1 || slideIds.has(id) || !['0', '1'].includes(values[3])) throw new Error(controlErrors.READ_CONTENT);
                slideIds.add(id);
                slides.push({ index, id, hidden: values[3] === '1', shapes: [] });
            } else if (line.startsWith('__LLBT_SHAPE__|')) {
                const values = line.split('|');
                const slide = slides[slides.length - 1];
                const coordinates = values.slice(2, 6).map(Number);
                if (values.length !== 8 || !slide || Number(values[1]) !== slide.index
                    || !coordinates.every(Number.isSafeInteger) || coordinates[2] < 0 || coordinates[3] < 0) {
                    throw new Error(controlErrors.READ_CONTENT);
                }
                slide.shapes.push({ left: coordinates[0], top: coordinates[1], width: coordinates[2], height: coordinates[3],
                    name: decode(values[6]), text: decode(values[7]) });
            }
        }
        if (declaredCount !== slideCount || slides.length !== declaredCount) throw new Error(controlErrors.READ_CONTENT);
        state.content = { slides };
    }
    return state;
};

export const runPowerPointControl = (request: PowerPointControlRequest, scriptPath: string): Promise<PowerPointState> => (
    new Promise((resolve, reject) => {
        const child = spawn('cscript.exe', [
            '//Nologo', scriptPath, request.action, request.filePath, String(request.slideIndex ?? 0),
            request.sectionId ?? '',
            String(request.slideId ?? 0),
        ], { windowsHide: true });
        let stdout = '';
        let timedOut = false;
        const timeout = setTimeout(() => {
            timedOut = true;
            child.kill();
            reject(new Error('PPT 응답 시간이 초과되었습니다. PowerPoint의 대화상자를 닫고 상태를 새로고침해주세요.'));
        }, request.action === 'content' || request.action === 'open' ? 45000 : 15000);
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => { stdout += chunk; });
        // Drain stderr, but return readable Korean messages instead of platform-encoded script errors.
        child.stderr.resume();
        child.on('error', () => {
            clearTimeout(timeout);
            reject(new Error('PPT 제어 프로그램을 실행하지 못했습니다. Windows 스크립트 실행 설정을 확인해주세요.'));
        });
        child.on('close', (code) => {
            clearTimeout(timeout);
            if (timedOut) return;
            if (code !== 0) {
                const errorCode = stdout.match(/__LLBT_CONTROL_ERROR__\|([A-Z_]+)/)?.[1];
                reject(new Error((errorCode && controlErrors[errorCode]) || controlErrors.CONTROL_FAILED));
                return;
            }
            try {
                resolve(parsePowerPointState(stdout, request.filePath));
            } catch (error) {
                reject(error);
            }
        });
    })
);
