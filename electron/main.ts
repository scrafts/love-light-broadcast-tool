import { app, BrowserWindow, Menu, dialog, ipcMain, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import * as path from 'path';
import * as fs from 'fs/promises';
import { runPowerPointMerge } from './powerpoint-merge';
import { runPowerPointControl, validatePowerPointControlRequest } from './powerpoint-control';
import { startPowerPointWatcher } from './powerpoint-watch';

let mainWindow: BrowserWindow | null = null;
let isCheckingForUpdate = false;
let isStartupUpdateCheck = false;
let isDownloadingUpdate = false;

const releaseUrl = 'https://github.com/scrafts/love-light-broadcast-tool/releases';
const powerPointExtensions = new Set(['.ppt', '.pptx', '.pptm']);

autoUpdater.autoDownload = false;

type PowerPointMergeRequest = {
    sourcePaths: Array<string | null>;
    folderPath: string;
    worshipType: string;
    basePath?: string;
    closingSourcePath?: string;
    closingSectionName?: string;
};

type PowerPointSongLookup = {
    query: string;
    candidates: string[];
};

type PowerPointMatchRequest = {
    folderPath: string;
    songs: PowerPointSongLookup[];
};

const isPowerPointFile = (filePath: string) => (
    !path.basename(filePath).startsWith('~$')
    && powerPointExtensions.has(path.extname(filePath).toLowerCase())
);

const normalizePowerPointTitle = (value: string) => value
    .normalize('NFKC')
    .toLocaleLowerCase('ko-KR')
    .replace(/[^0-9a-z가-힣]/g, '');

const removeTrailingParenthetical = (value: string) => value
    .normalize('NFKC')
    .replace(/\s*\(.*\)\s*$/, '')
    .trim();

const removeHymnNumber = (value: string) => value.replace(/^\s*\d+\s*장\s*/, '').trim();

const getPowerPointTitleAliases = (filePath: string) => {
    const title = path.parse(filePath).name;
    const titleWithoutParenthetical = removeTrailingParenthetical(title);
    return [...new Set([
        title,
        removeHymnNumber(title),
        titleWithoutParenthetical,
        removeHymnNumber(titleWithoutParenthetical),
    ].map(normalizePowerPointTitle).filter(Boolean))];
};

const getWorshipDeckTitle = (worshipType: string) => {
    if (worshipType.includes('수요')) return '생방송자막수';
    if (worshipType.includes('금요')) return '생방송자막금';
    if (worshipType.includes('주일')) return '생방송자막주일';
    return null;
};

const findPowerPointFiles = async (folderPath: string): Promise<string[]> => {
    const files: string[] = [];
    const entries = await fs.readdir(folderPath, { withFileTypes: true });

    for (const entry of entries) {
        const entryPath = path.join(folderPath, entry.name);
        if (entry.isDirectory()) {
            files.push(...await findPowerPointFiles(entryPath));
        } else if (entry.isFile() && isPowerPointFile(entryPath)) {
            files.push(entryPath);
        }
    }

    return files;
};

const selectPowerPointFolder = async () => {
    if (!mainWindow) return null;

    const result = await dialog.showOpenDialog(mainWindow, {
        title: '찬양 PowerPoint 폴더 선택',
        properties: ['openDirectory'],
    });

    return result.canceled ? null : result.filePaths[0];
};

const selectPowerPointFile = async () => {
    if (!mainWindow) return null;

    const result = await dialog.showOpenDialog(mainWindow, {
        title: '예배 기준 PowerPoint 선택',
        properties: ['openFile'],
        filters: [
            { name: 'PowerPoint 파일', extensions: ['pptx', 'pptm', 'ppt'] },
        ],
    });

    return result.canceled ? null : result.filePaths[0];
};

const findDesktopWorshipDecks = async (normalizedTitle: string) => {
    const oneDrivePath = process.env.OneDrive;
    const desktopCandidates = [
        app.getPath('desktop'),
        oneDrivePath ? path.join(oneDrivePath, '바탕 화면') : '',
        oneDrivePath ? path.join(oneDrivePath, 'Desktop') : '',
        path.join(app.getPath('home'), 'Desktop'),
    ].filter(Boolean);
    const uniqueDesktopPaths = [...new Set(desktopCandidates.map((desktopPath) => path.resolve(desktopPath)))];
    const matches: string[] = [];

    for (const desktopPath of uniqueDesktopPaths) {
        try {
            const entries = await fs.readdir(desktopPath, { withFileTypes: true });
            for (const entry of entries) {
                const filePath = path.join(desktopPath, entry.name);
                if (entry.isFile()
                    && isPowerPointFile(filePath)
                    && normalizePowerPointTitle(path.parse(filePath).name) === normalizedTitle) {
                    matches.push(filePath);
                }
            }
        } catch {
            // Some systems expose only one of the Desktop paths above.
        }
    }

    return [...new Set(matches.map((filePath) => path.resolve(filePath)))];
};

const getPowerPointMergeScriptPath = () => (
    app.isPackaged
        ? path.join(process.resourcesPath, 'powerpoint-merge.vbs')
        : path.join(app.getAppPath(), 'electron', 'powerpoint-merge.vbs')
);

const registerPowerPointHandlers = () => {
    let stopWatching: (() => void) | null = null;
    const stopWatcher = () => { stopWatching?.(); stopWatching = null; };
    app.once('before-quit', stopWatcher);
    ipcMain.handle('powerpoint:watch', (_event, filePath: string | null) => {
        stopWatcher();
        if (filePath === null) return { success: true, message: '' };
        try {
            validatePowerPointControlRequest({ filePath, action: 'status' });
            const scriptPath = app.isPackaged ? path.join(process.resourcesPath, 'powerpoint-watch.ps1')
                : path.join(app.getAppPath(), 'electron', 'powerpoint-watch.ps1');
            stopWatching = startPowerPointWatcher(filePath, scriptPath,
                (position) => mainWindow?.webContents.send('powerpoint:position', position),
                () => mainWindow?.webContents.send('powerpoint:position', { filePath, error: 'WATCH_FAILED' }));
            return { success: true, message: '' };
        } catch {
            return { success: false, message: 'PPT 실시간 연결을 시작하지 못했습니다.' };
        }
    });
    let isControllingPowerPoint = false;
    ipcMain.handle('powerpoint:control', async (_event, value: unknown) => {
        if (isControllingPowerPoint) {
            return { success: false, message: 'PPT를 제어하는 중입니다. 잠시 후 다시 시도해주세요.' };
        }
        try {
            const request = validatePowerPointControlRequest(value);
            isControllingPowerPoint = true;
            const scriptPath = app.isPackaged
                ? path.join(process.resourcesPath, 'powerpoint-control.vbs')
                : path.join(app.getAppPath(), 'electron', 'powerpoint-control.vbs');
            const state = await runPowerPointControl(request, scriptPath);
            return { success: true, message: '', state };
        } catch (error) {
            return { success: false, message: error instanceof Error ? error.message : 'PPT를 제어하지 못했습니다.' };
        } finally {
            isControllingPowerPoint = false;
        }
    });
    ipcMain.handle('powerpoint:select-folder', selectPowerPointFolder);
    ipcMain.handle('powerpoint:select-file', selectPowerPointFile);

    ipcMain.handle('powerpoint:open-file', async (_event, filePath: string) => {
        if (typeof filePath !== 'string' || !path.isAbsolute(filePath) || !isPowerPointFile(filePath)) {
            return { success: false, message: '올바른 PowerPoint 파일만 열 수 있습니다.' };
        }

        try {
            await fs.access(filePath);
            const openError = await shell.openPath(filePath);
            return openError
                ? { success: false, message: openError }
                : { success: true, message: '', outputPath: filePath };
        } catch (error) {
            return {
                success: false,
                message: error instanceof Error ? error.message : '찬양 PPT를 열지 못했습니다.',
            };
        }
    });

    ipcMain.handle('powerpoint:open-worship', async (_event, worshipType: string) => {
        const worshipDeckTitle = getWorshipDeckTitle(worshipType ?? '');
        if (!worshipDeckTitle) {
            return {
                success: false,
                message: '수요·금요·주일예배의 생방송자막 PPT만 자동으로 열 수 있습니다.',
            };
        }

        try {
            const matches = await findDesktopWorshipDecks(worshipDeckTitle);
            if (matches.length === 0) {
                return { success: false, message: `바탕 화면에서 예배 PPT를 찾지 못했습니다: ${worshipType}` };
            }
            if (matches.length > 1) {
                return { success: false, message: `바탕 화면에 같은 예배 PPT가 여러 개입니다: ${worshipType}` };
            }

            const openError = await shell.openPath(matches[0]);
            return openError
                ? { success: false, message: openError }
                : { success: true, message: '', outputPath: matches[0] };
        } catch (error) {
            return {
                success: false,
                message: error instanceof Error ? error.message : '예배 PPT를 열지 못했습니다.',
            };
        }
    });

    ipcMain.handle('powerpoint:find-songs', async (_event, request: PowerPointMatchRequest) => {
        const folderPath = request?.folderPath;
        const songs = Array.isArray(request?.songs) ? request.songs : [];

        if (!folderPath || !path.isAbsolute(folderPath)) {
            return songs.map(() => ({ status: 'missing', message: '찬양 PPT 폴더를 선택해주세요.' }));
        }

        try {
            const files = await findPowerPointFiles(folderPath);
            const filesByTitle = new Map<string, string[]>();

            for (const filePath of files) {
                for (const normalizedTitle of getPowerPointTitleAliases(filePath)) {
                    const matches = filesByTitle.get(normalizedTitle) ?? [];
                    matches.push(filePath);
                    filesByTitle.set(normalizedTitle, matches);
                }
            }

            return songs.map((song) => {
                const candidates = Array.isArray(song.candidates) ? song.candidates : [];
                const matchedPaths = [...new Set(candidates.flatMap((candidate) => (
                    filesByTitle.get(normalizePowerPointTitle(candidate)) ?? []
                )))].sort((left, right) => (
                    path.relative(folderPath, left).localeCompare(
                        path.relative(folderPath, right),
                        'ko-KR',
                        { numeric: true },
                    )
                ));

                if (matchedPaths.length === 1) {
                    return {
                        status: 'matched',
                        filePath: matchedPaths[0],
                        message: path.basename(matchedPaths[0]),
                    };
                }
                if (matchedPaths.length > 1) {
                    const visibleMatches = matchedPaths.slice(0, 2);
                    return {
                        status: 'ambiguous',
                        message: matchedPaths.length > 2
                            ? `같은 제목의 PPT가 ${matchedPaths.length}개 있습니다. 앞의 2개를 표시합니다.`
                            : `같은 제목의 PPT가 ${matchedPaths.length}개 있습니다.`,
                        options: visibleMatches.map((filePath) => ({
                            filePath,
                            label: path.relative(folderPath, filePath),
                        })),
                    };
                }

                return {
                    status: 'missing',
                    message: `일치하는 PPT를 찾지 못했습니다: ${song.query}`,
                };
            });
        } catch (error) {
            const message = error instanceof Error ? error.message : '찬양 PPT 폴더를 읽지 못했습니다.';
            return songs.map(() => ({ status: 'missing', message }));
        }
    });

    ipcMain.handle('powerpoint:merge-files', async (_event, request: PowerPointMergeRequest) => {
        const sourcePaths = Array.isArray(request?.sourcePaths) ? request.sourcePaths : [];
        const availableSourcePaths = sourcePaths.filter((filePath): filePath is string => filePath !== null);
        const folderPath = request?.folderPath;
        const worshipType = request?.worshipType ?? '';
        const selectedBasePath = request?.basePath;
        const closingSourcePath = request?.closingSourcePath;
        const closingSectionName = request?.closingSectionName;

        if (!availableSourcePaths.every((filePath) => typeof filePath === 'string' && path.isAbsolute(filePath) && isPowerPointFile(filePath))) {
            return { success: false, message: '올바른 PowerPoint 파일만 선택할 수 있습니다.' };
        }
        if (closingSourcePath && (!path.isAbsolute(closingSourcePath) || !isPowerPointFile(closingSourcePath))) {
            return { success: false, message: '후반부 찬양 PowerPoint 파일이 올바르지 않습니다.' };
        }
        if (!folderPath || !path.isAbsolute(folderPath)) {
            return { success: false, message: '찬양 PPT 폴더를 다시 선택해주세요.' };
        }

        try {
            const worshipDeckTitle = getWorshipDeckTitle(worshipType);
            let basePath = selectedBasePath;

            if (!basePath && worshipDeckTitle) {
                const baseMatches = await findDesktopWorshipDecks(worshipDeckTitle);
                if (baseMatches.length !== 1) {
                    throw new Error(baseMatches.length === 0
                        ? `바탕 화면에서 예배 기준 PPT를 찾지 못했습니다: ${worshipType}`
                        : `바탕 화면에 같은 예배 기준 PPT가 여러 개입니다: ${worshipType}`);
                }
                [basePath] = baseMatches;
            }

            if (!basePath || !path.isAbsolute(basePath) || !isPowerPointFile(basePath)) {
                throw new Error('예배 기준 PPT를 직접 선택해주세요.');
            }

            await Promise.all([...availableSourcePaths, basePath, ...(closingSourcePath ? [closingSourcePath] : [])].map((filePath) => fs.access(filePath)));
            const temporaryDirectory = path.join(app.getPath('temp'), 'love-light-broadcast-tool');
            const baseExtension = path.extname(basePath);
            const temporaryPath = path.join(
                temporaryDirectory,
                `${path.parse(basePath).name}-임시-${Date.now()}${baseExtension}`,
            );

            await fs.mkdir(temporaryDirectory, { recursive: true });
            try {
                await fs.copyFile(basePath, temporaryPath);
            } catch {
                throw new Error('예배 기준 PPT의 임시 복사본을 만들지 못했습니다.');
            }

            await runPowerPointMerge({ sourcePaths, basePath: temporaryPath, closingSectionName, closingSourcePath }, getPowerPointMergeScriptPath());
            const openError = await shell.openPath(temporaryPath);
            if (openError) throw new Error(openError);

            return {
                success: true,
                message: '',
                outputPath: temporaryPath,
            };
        } catch (error) {
            return {
                success: false,
                message: error instanceof Error ? error.message : 'PowerPoint 슬라이드 합치기에 실패했습니다.',
            };
        }
    });
};

const showUpdateMessage = (type: 'info' | 'error', title: string, message: string) => {
    if (!mainWindow) return;

    dialog.showMessageBox(mainWindow, {
        type,
        title,
        message,
        buttons: ['확인'],
    });
};

const getUpdateErrorMessage = (error: Error) => {
    const message = error.message || String(error);

    if (message.includes('404') && message.includes('releases.atom')) {
        return [
            'GitHub 릴리즈 정보를 가져오지 못했습니다.',
            '',
            '현재 업데이트 저장소가 비공개(private)라서 설치된 프로그램이 인증 없이 릴리즈 정보를 읽을 수 없습니다.',
            '',
            '해결 방법:',
            '1. GitHub 저장소를 public으로 변경합니다.',
            '2. 또는 업데이트 배포용 public 저장소를 따로 만들고 publish 설정을 그 저장소로 바꿉니다.',
            '',
            '앱 안에 GitHub 토큰을 넣는 방식은 토큰 유출 위험이 있어 권장하지 않습니다.',
        ].join('\n');
    }

    if (message.includes('ERR_INTERNET_DISCONNECTED') || message.includes('ENOTFOUND')) {
        return '네트워크 연결을 확인한 뒤 다시 시도해주세요.';
    }

    return `업데이트 확인 중 오류가 발생했습니다.\n\n${message}`;
};

const manualUpdateCheck = () => {
    if (!app.isPackaged) {
        showUpdateMessage(
            'info',
            '업데이트 확인',
            '개발 실행 중에는 자동 업데이트를 확인할 수 없습니다. 배포된 프로그램에서는 GitHub Releases를 기준으로 업데이트를 확인합니다.'
        );
        return;
    }

    if (isCheckingForUpdate) {
        showUpdateMessage('info', '업데이트 확인', '이미 업데이트를 확인하고 있습니다.');
        return;
    }

    isCheckingForUpdate = true;
    autoUpdater.checkForUpdates().catch((error) => {
        const shouldShowError = isCheckingForUpdate;
        isCheckingForUpdate = false;
        if (shouldShowError) {
            showUpdateMessage('error', '업데이트 오류', getUpdateErrorMessage(error));
        }
    });
};

const startupUpdateCheck = () => {
    if (!app.isPackaged) return;

    isStartupUpdateCheck = true;
    autoUpdater.checkForUpdates().catch(() => {
        // 시작 시 자동 확인 실패는 조용히 넘기고, 사용자가 메뉴에서 직접 확인할 때만 자세히 안내합니다.
        isStartupUpdateCheck = false;
    });
};

const askToDownloadUpdate = (version: string) => {
    if (!mainWindow) return false;

    const response = dialog.showMessageBoxSync(mainWindow, {
        type: 'question',
        title: '업데이트 확인',
        message: `업데이트가 있습니다.\n\n새 버전: ${version}\n다운로드 하겠습니까?`,
        buttons: ['다운로드', '나중에'],
        defaultId: 0,
        cancelId: 1,
    });

    return response === 0;
};

const downloadUpdate = () => {
    isDownloadingUpdate = true;
    autoUpdater.downloadUpdate().catch((error) => {
        if (isDownloadingUpdate) {
            showUpdateMessage('error', '업데이트 오류', getUpdateErrorMessage(error));
        }
        isCheckingForUpdate = false;
        isStartupUpdateCheck = false;
        isDownloadingUpdate = false;
    });
};

const createMenu = () => {
    const menu = Menu.buildFromTemplate([
        {
            label: '파일',
            submenu: [
                {
                    label: '찬양 PPT 폴더 선택',
                    click: async () => {
                        const folderPath = await selectPowerPointFolder();
                        if (folderPath && mainWindow) {
                            mainWindow.webContents.send('powerpoint:folder-selected', folderPath);
                        }
                    },
                },
                { type: 'separator' },
                {
                    label: '업데이트 확인',
                    click: manualUpdateCheck,
                },
                {
                    label: 'GitHub 릴리즈 열기',
                    click: () => shell.openExternal(releaseUrl),
                },
                { type: 'separator' },
                {
                    label: '종료',
                    accelerator: 'CmdOrCtrl+Q',
                    click: () => app.quit(),
                },
            ],
        },
        {
            label: '편집',
            submenu: [
                { label: '실행 취소', role: 'undo' },
                { label: '다시 실행', role: 'redo' },
                { type: 'separator' },
                { label: '잘라내기', role: 'cut' },
                { label: '복사', role: 'copy' },
                { label: '붙여넣기', role: 'paste' },
                { label: '전체 선택', role: 'selectAll' },
            ],
        },
        {
            label: '보기',
            submenu: [
                { label: '확대', role: 'zoomIn' },
                { label: '축소', role: 'zoomOut' },
                { label: '실제 크기', role: 'resetZoom' },
                { type: 'separator' },
                { label: '새로고침', role: 'reload' },
            ],
        },
        {
            label: '도움말',
            submenu: [
                {
                    label: '현재 버전 보기',
                    click: () => showUpdateMessage('info', '버전 정보', `현재 버전: ${app.getVersion()}`),
                },
                {
                    label: 'GitHub 저장소 열기',
                    click: () => shell.openExternal('https://github.com/scrafts/love-light-broadcast-tool'),
                },
            ],
        },
    ]);

    Menu.setApplicationMenu(menu);
};

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 600,
        height: 860,
        minWidth: 600,
        maxWidth: 600,
        minHeight: 720,
        resizable: false,
        maximizable: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
        },
        autoHideMenuBar: false,
        icon: path.join(__dirname, '../public/icon.png') // 아이콘 경로 (추후 추가 필요)
    });

    // 개발 모드와 프로덕션 모드 분기
    if (process.env.VITE_DEV_SERVER_URL) {
        mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
        // 개발 모드에서만 개발자 도구 열기
        // mainWindow.webContents.openDevTools(); 
    } else {
        // 빌드된 파일 로드
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }
}

app.whenReady().then(() => {
    registerPowerPointHandlers();
    createMenu();
    createWindow();

    startupUpdateCheck();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

autoUpdater.on('checking-for-update', () => {
    // Background checks should stay quiet. Manual checks set isCheckingForUpdate before calling autoUpdater.
});

autoUpdater.on('update-available', (info) => {
    const shouldAskToDownload = isCheckingForUpdate || isStartupUpdateCheck;
    isStartupUpdateCheck = false;

    if (!shouldAskToDownload) return;

    if (askToDownloadUpdate(info.version)) {
        downloadUpdate();
        return;
    }

    isCheckingForUpdate = false;
});

autoUpdater.on('update-not-available', () => {
    if (isCheckingForUpdate) {
        showUpdateMessage('info', '업데이트 확인', '현재 최신 버전을 사용하고 있습니다.');
    }
    isCheckingForUpdate = false;
    isStartupUpdateCheck = false;
});

autoUpdater.on('update-downloaded', (info) => {
    isCheckingForUpdate = false;
    isStartupUpdateCheck = false;
    isDownloadingUpdate = false;
    if (!mainWindow) return;

    const response = dialog.showMessageBoxSync(mainWindow, {
        type: 'question',
        title: '업데이트 준비 완료',
        message: `새 버전 ${info.version} 다운로드가 완료되었습니다.\n지금 설치하고 프로그램을 다시 시작할까요?`,
        buttons: ['지금 설치', '나중에'],
        defaultId: 0,
        cancelId: 1,
    });

    if (response === 0) {
        autoUpdater.quitAndInstall();
    }
});

autoUpdater.on('error', (error) => {
    if (isCheckingForUpdate || isDownloadingUpdate) {
        showUpdateMessage('error', '업데이트 오류', getUpdateErrorMessage(error));
    }
    isCheckingForUpdate = false;
    isStartupUpdateCheck = false;
    isDownloadingUpdate = false;
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
