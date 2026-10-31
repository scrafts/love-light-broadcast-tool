import { spawn } from 'child_process';

export type PowerPointPosition = { filePath: string; currentSlide?: number; currentSlideId?: number;
    slideCount?: number; isSlideShow?: boolean; error?: string };

export const startPowerPointWatcher = (filePath: string, scriptPath: string,
    onPosition: (position: PowerPointPosition) => void, onFailure: () => void) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-File', scriptPath,
        '-FilePath', filePath, '-ParentPid', String(process.pid)], { windowsHide: true });
    let buffer = '';
    let stopped = false;
    let failed = false;
    const fail = () => { if (!stopped && !failed) { failed = true; onFailure(); } };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
        buffer += chunk;
        let newline: number;
        while ((newline = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            try {
                const position = JSON.parse(line);
                if (typeof position.error === 'string') onPosition({ filePath, error: position.error });
                else if (Number.isSafeInteger(position.currentSlide) && Number.isSafeInteger(position.currentSlideId)
                    && Number.isSafeInteger(position.slideCount)
                    && (position.slideCount === 0 ? position.currentSlide === 0 && position.currentSlideId === 0 && position.isSlideShow === false
                        : position.currentSlide > 0 && position.currentSlideId > 0 && position.slideCount >= position.currentSlide)
                    && typeof position.isSlideShow === 'boolean') onPosition({ ...position, filePath });
            } catch { /* Non-protocol host output is not a position update. */ }
        }
    });
    child.stderr.resume();
    child.on('error', fail);
    child.on('close', fail);
    return () => { stopped = true; child.kill(); };
};
