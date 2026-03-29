export type FileType =
  | 'code'
  | 'document'
  | 'image'
  | 'video'
  | 'audio'
  | 'archive'
  | 'config'
  | 'folder'
  | 'other'

export interface FileNode {
  name: string
  path: string
  size: number
  type: 'file' | 'folder'
  extension?: string
  fileType: FileType
  modifiedAt: string
  childCount?: number
}

export interface ScanResult {
  rootPath: string
  totalSize: number
  totalFiles: number
  totalFolders: number
  nodes: FileNode[]
}

export interface ProgressInfo {
  scanned: number
  currentPath: string
  isComplete: boolean
}

export interface ReadFileResult {
  success: boolean
  content?: string
  error?: string
}

export interface DeleteResult {
  success: boolean
  error?: string
}

export interface SpreadsheetData {
  headers: string[]
  rows: string[][]
}

export interface SpreadsheetResult {
  success: boolean
  data?: SpreadsheetData
  sheetNames?: string[]
  sheetName?: string
  truncated?: boolean
  totalRows?: number
  error?: string
}

export interface ImageResult {
  success: boolean
  dataUrl?: string
  width?: number
  height?: number
  error?: string
}

export interface ElectronAPI {
  selectDirectory: () => Promise<string | null>
  scanDirectory: (dirPath: string) => Promise<ScanResult>
  scanDirectoryFull: (dirPath: string) => Promise<ScanResult>
  clearCache: () => Promise<boolean>
  readTextFile: (filePath: string) => Promise<ReadFileResult>
  forceReadTextFile: (filePath: string) => Promise<ReadFileResult>
  readSpreadsheetFile: (filePath: string) => Promise<SpreadsheetResult>
  readSpreadsheetSheet: (filePath: string, sheetName: string) => Promise<SpreadsheetResult>
  readImageFile: (filePath: string) => Promise<ImageResult>
  deleteItem: (itemPath: string) => Promise<DeleteResult>
  onScanProgress: (callback: (progress: ProgressInfo) => void) => void
  removeScanProgressListener: () => void
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}
