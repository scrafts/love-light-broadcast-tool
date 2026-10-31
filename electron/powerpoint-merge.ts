import { spawn } from 'child_process';

type MergeRequest = { sourcePaths: Array<string | null>; basePath: string; closingSectionName?: string; closingSourcePath?: string };

const mergeErrors: Record<string, string> = {
    INVALID_ARGUMENTS: 'PowerPoint 병합에 필요한 파일 정보가 올바르지 않습니다.',
    CREATE_POWERPOINT: 'Microsoft PowerPoint를 실행하지 못했습니다.',
    OPEN_BASE: '임시 예배 PPT를 열지 못했습니다. 파일이 열려 있다면 닫고 다시 시도해주세요.',
    READ_SECTIONS: '예배 PPT의 구역 정보를 읽지 못했습니다.',
    NO_SONG_SECTIONS: '예배 PPT에서 숫자로 된 찬양 구역을 찾지 못했습니다.',
    DELETE_SECTIONS: '기존 찬양 구역을 정리하지 못했습니다.',
    DELETE_SLIDES: '기존 찬양 슬라이드를 삭제하지 못했습니다.',
    INSERT_SLIDES: '찬양 슬라이드를 가져오지 못했습니다.',
    MISSING_CLOSING_SECTION: '예배 PPT에서 후반부 찬양 구역을 찾지 못했습니다.',
    REBUILD_SECTIONS: '예배 PPT의 구역을 다시 구성하지 못했습니다.',
    SAVE_RESULT: '수정한 임시 예배 PPT를 저장하지 못했습니다.',
};

export const runPowerPointMerge = (request: MergeRequest, scriptPath: string, timeoutMilliseconds = 120000) => (
    new Promise<void>((resolve, reject) => {
        const child = spawn('cscript.exe', ['//Nologo', scriptPath, request.basePath,
            String(request.sourcePaths.length), ...request.sourcePaths.map((filePath) => filePath ?? ''),
            request.closingSectionName ?? '', request.closingSourcePath ?? '',
        ], { windowsHide: true });
        let stdout = '';
        let stderr = '';
        let finished = false;
        const timeout = setTimeout(() => {
            if (finished) return;
            finished = true;
            // Stop only this script, never the user's PowerPoint application.
            child.kill();
            reject(new Error('PPT 합치기가 2분 안에 완료되지 않아 중단했습니다. PowerPoint에 열린 대화상자를 확인한 뒤 다시 시도해주세요.'));
        }, timeoutMilliseconds);
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => { stdout += chunk; });
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk) => { stderr += chunk; });
        child.on('error', (error: NodeJS.ErrnoException) => {
            if (finished) return;
            finished = true;
            clearTimeout(timeout);
            reject(new Error(error.code === 'EPERM'
                ? 'Windows 보안 프로그램이 PowerPoint 자동화를 차단했습니다.'
                : 'PowerPoint 자동화 프로그램을 실행하지 못했습니다.'));
        });
        child.on('close', (code) => {
            if (finished) return;
            finished = true;
            clearTimeout(timeout);
            if (code === 0) { resolve(); return; }
            const errorCode = stdout.match(/__LLBT_ERROR__([A-Z_]+)/)?.[1];
            reject(new Error((errorCode && mergeErrors[errorCode]) || stderr.trim() || 'PowerPoint 슬라이드 합치기에 실패했습니다.'));
        });
    })
);
