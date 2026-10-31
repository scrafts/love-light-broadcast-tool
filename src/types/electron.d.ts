export type PowerPointControlAction = 'open' | 'status' | 'content' | 'start' | 'previous' | 'next' | 'goto' | 'slide' | 'section' | 'end';

export type PowerPointTextShape = { name: string; text: string; left: number; top: number; width: number; height: number };
export type PowerPointSlide = { id: number; index: number; hidden: boolean; shapes: PowerPointTextShape[] };
export type PowerPointContent = { slides: PowerPointSlide[] };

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
  content?: PowerPointContent;
};

export type PowerPointControlResult = {
  success: boolean;
  message: string;
  state?: PowerPointState;
};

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
      watchPowerPoint: (filePath: string | null) => Promise<{ success: boolean; message: string }>;
      onPowerPointPosition: (callback: (position: { filePath: string; currentSlide?: number; currentSlideId?: number;
        slideCount?: number; isSlideShow?: boolean; error?: string }) => void) => () => void;
      controlPowerPoint: (request: {
        filePath: string;
        action: PowerPointControlAction;
        slideIndex?: number;
        sectionId?: string;
        slideId?: number;
      }) => Promise<PowerPointControlResult>;
      selectPowerPointFolder: () => Promise<string | null>;
      selectPowerPointFile: () => Promise<string | null>;
      openPowerPointFile: (filePath: string) => Promise<PowerPointResult>;
      openWorshipPowerPoint: (worshipType: string) => Promise<PowerPointResult>;
      findSongPowerPoints: (request: {
        folderPath: string;
        songs: Array<{ query: string; candidates: string[] }>;
      }) => Promise<PowerPointSongMatch[]>;
      mergePowerPointFiles: (request: {
        sourcePaths: Array<string | null>;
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
