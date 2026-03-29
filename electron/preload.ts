import { contextBridge, ipcRenderer } from 'electron'

interface FileNode {
  name: string
  path: string
  size: number
  type: 'file' | 'folder'
  extension?: string
  fileType: string
  modifiedAt: string
  childCount?: number
}

interface ScanResult {
  rootPath: string
  totalSize: number
  totalFiles: number
  totalFolders: number
  nodes: FileNode[]
}

interface ProgressInfo {
  scanned: number
  currentPath: string
  isComplete: boolean
}

interface ReadFileResult {
  success: boolean
  content?: string
  error?: string
}

interface DeleteResult {
  success: boolean
  error?: string
}

interface SpreadsheetData {
  headers: string[]
  rows: string[][]
}

interface SpreadsheetResult {
  success: boolean
  data?: SpreadsheetData
  sheetNames?: string[]
  sheetName?: string
  truncated?: boolean
  totalRows?: number
  error?: string
}

interface ImageResult {
  success: boolean
  dataUrl?: string
  error?: string
}

interface ElectronAPI {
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

const electronAPI: ElectronAPI = {
  selectDirectory: () => ipcRenderer.invoke('select-directory'),
  scanDirectory: (dirPath: string) => ipcRenderer.invoke('scan-directory', dirPath),
  scanDirectoryFull: (dirPath: string) => ipcRenderer.invoke('scan-directory-full', dirPath),
  clearCache: () => ipcRenderer.invoke('clear-cache'),
  readTextFile: (filePath: string) => ipcRenderer.invoke('read-text-file', filePath),
  forceReadTextFile: (filePath: string) => ipcRenderer.invoke('force-read-text-file', filePath),
  readSpreadsheetFile: (filePath: string) => ipcRenderer.invoke('read-spreadsheet-file', filePath),
  readSpreadsheetSheet: (filePath: string, sheetName: string) => ipcRenderer.invoke('read-spreadsheet-sheet', filePath, sheetName),
  readImageFile: (filePath: string) => ipcRenderer.invoke('read-image-file', filePath),
  deleteItem: (itemPath: string) => ipcRenderer.invoke('delete-item', itemPath),
  onScanProgress: (callback) => {
    ipcRenderer.on('scan-progress', (_event, progress) => callback(progress))
  },
  removeScanProgressListener: () => {
    ipcRenderer.removeAllListeners('scan-progress')
  }
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)
