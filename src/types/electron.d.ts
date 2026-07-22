export {};

type PowerPointResult = {
  success: boolean;
  message: string;
  outputPath?: string;
};

type PowerPointSongMatch = {
  status: 'matching' | 'matched' | 'missing' | 'ambiguous';
  filePath?: string;
  message: string;
  options?: Array<{ filePath: string; label: string }>;
};

declare global {
  interface Window {
    electronAPI?: {
      selectPowerPointFolder: () => Promise<string | null>;
      selectPowerPointFile: () => Promise<string | null>;
      openPowerPointFile: (filePath: string) => Promise<PowerPointResult>;
      openWorshipPowerPoint: (worshipType: string) => Promise<PowerPointResult>;
      findSongPowerPoints: (request: {
        folderPath: string;
        songs: Array<{ query: string; candidates: string[] }>;
      }) => Promise<PowerPointSongMatch[]>;
      mergePowerPointFiles: (request: {
        sourcePaths: string[];
        folderPath: string;
        worshipType: string;
        basePath?: string;
        closingSourcePath?: string;
        closingSectionName?: string;
      }) => Promise<PowerPointResult>;
      onPowerPointFolderSelected: (callback: (folderPath: string) => void) => () => void;
    };
  }
}
