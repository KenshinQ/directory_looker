import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import path from 'path'
import fs from 'fs'
import { execSync } from 'child_process'
import os from 'os'

// File type definitions
type FileType =
  | 'code'
  | 'document'
  | 'image'
  | 'video'
  | 'audio'
  | 'archive'
  | 'config'
  | 'folder'
  | 'other'

interface FileNode {
  name: string
  path: string
  size: number
  type: 'file' | 'folder'
  extension?: string
  fileType: FileType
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

// Directory scan cache
interface CacheEntry {
  result: ScanResult
  timestamp: number
}
const scanCache = new Map<string, CacheEntry>()
const CACHE_TTL = 5 * 60 * 1000 // 5 minutes cache

// File type mapping
const getFileType = (extension: string): FileType => {
  const ext = extension.toLowerCase()

  const typeMap: Record<string, FileType> = {
    // Code
    '.ts': 'code', '.tsx': 'code', '.js': 'code', '.jsx': 'code',
    '.py': 'code', '.java': 'code', '.c': 'code', '.cpp': 'code',
    '.h': 'code', '.hpp': 'code', '.go': 'code', '.rs': 'code',
    '.rb': 'code', '.php': 'code', '.swift': 'code', '.kt': 'code',
    '.cs': 'code', '.scala': 'code', '.vue': 'code', '.svelte': 'code',

    // Documents
    '.md': 'document', '.txt': 'document', '.pdf': 'document',
    '.doc': 'document', '.docx': 'document', '.xls': 'document',
    '.xlsx': 'document', '.ppt': 'document', '.pptx': 'document',
    '.odt': 'document', '.rtf': 'document', '.tex': 'document',

    // Images
    '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.gif': 'image',
    '.bmp': 'image', '.svg': 'image', '.webp': 'image', '.ico': 'image',
    '.tiff': 'image', '.psd': 'image', '.ai': 'image', '.eps': 'image',

    // Videos
    '.mp4': 'video', '.avi': 'video', '.mov': 'video', '.wmv': 'video',
    '.flv': 'video', '.mkv': 'video', '.webm': 'video', '.m4v': 'video',

    // Audio
    '.mp3': 'audio', '.wav': 'audio', '.flac': 'audio', '.aac': 'audio',
    '.ogg': 'audio', '.wma': 'audio', '.m4a': 'audio',

    // Archives
    '.zip': 'archive', '.rar': 'archive', '.7z': 'archive', '.tar': 'archive',
    '.gz': 'archive', '.bz2': 'archive', '.xz': 'archive', '.iso': 'archive',

    // Config
    '.json': 'config', '.yaml': 'config', '.yml': 'config', '.xml': 'config',
    '.toml': 'config', '.ini': 'config', '.env': 'config', '.conf': 'config',
    '.config': 'config'
  }

  return typeMap[ext] || 'other'
}

// Get folder size using native platform APIs
// Note: For quick mode, we use a SIMPLE estimation - just immediate files
// This avoids deep scanning while still providing reasonable estimates
const getFolderSizeNative = (dirPath: string): number => {
  const platform = os.platform()
  
  try {
    if (platform === 'win32') {
      // Windows: Use PowerShell + LINQ for much faster directory size calculation
      // Using [System.Linq.Enumerable]::Sum is significantly faster than 'dir /s' command
      const escapedPath = dirPath.replace(/'/g, "''")
      // Use regular string concatenation to avoid template literal issues with $args
      const psScript = '[System.Linq.Enumerable]::Sum([System.IO.DirectoryInfo]::new(\'' + escapedPath + '\').EnumerateFiles(\'*\', [System.IO.SearchOption]::AllDirectories), [Func[System.IO.FileInfo, int64]]{$args[0].Length})'
      
      const result = execSync('powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "' + psScript + '"', { 
        encoding: 'utf8',
        timeout: 60000,
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024  // 10MB buffer for large directories
      })
      
      const size = parseInt(result.trim(), 10)
      return isNaN(size) ? 0 : size
      
    } else if (platform === 'darwin') {
      // macOS: Use du command with -sk for size in KB
      const result = execSync(`du -sk "${dirPath}" 2>/dev/null | cut -f1`, { 
        encoding: 'utf8',
        timeout: 30000
      })
      const sizeKb = parseInt(result.trim(), 10)
      return isNaN(sizeKb) ? 0 : sizeKb * 1024
      
    } else {
      // Linux: Use du command
      const result = execSync(`du -sb "${dirPath}" 2>/dev/null | cut -f1`, { 
        encoding: 'utf8',
        timeout: 30000
      })
      const size = parseInt(result.trim(), 10)
      return isNaN(size) ? 0 : size
    }
  } catch (err) {
    console.error(`Error getting folder size for ${dirPath}:`, err)
    return 0
  }
}

// Get folder item count using native APIs
const getFolderItemCount = (dirPath: string): number => {
  const platform = os.platform()
  
  try {
    if (platform === 'win32') {
      // Windows: Use PowerShell + LINQ for faster file counting
      const escapedPath = dirPath.replace(/'/g, "''")
      // Use regular string concatenation to avoid template literal issues
      const psScript = '[System.Linq.Enumerable]::Count([System.IO.DirectoryInfo]::new(\'' + escapedPath + '\').EnumerateFiles(\'*\', [System.IO.SearchOption]::AllDirectories))'
      
      const result = execSync('powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "' + psScript + '"', { 
        encoding: 'utf8',
        timeout: 60000,
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024
      })
      
      const count = parseInt(result.trim(), 10)
      return isNaN(count) ? 0 : count
      
    } else if (platform === 'darwin') {
      // macOS: Use find to count items
      const result = execSync(`find "${dirPath}" -maxdepth 1 -type f -o -type d | wc -l`, { 
        encoding: 'utf8',
        timeout: 10000
      })
      const count = parseInt(result.trim(), 10)
      // Subtract 1 for the directory itself
      return Math.max(0, isNaN(count) ? 0 : count - 1)
      
    } else {
      // Linux
      const result = execSync(`ls -A "${dirPath}" | wc -l`, { 
        encoding: 'utf8',
        timeout: 10000
      })
      const count = parseInt(result.trim(), 10)
      return isNaN(count) ? 0 : count
    }
  } catch (err) {
    console.error(`Error getting folder count for ${dirPath}:`, err)
    return 0
  }
}

// Fallback: Calculate folder size using Node.js (for full scan)
const calculateFolderSizeNode = (dirPath: string): { size: number, files: number, folders: number } => {
  let size = 0
  let files = 0
  let folders = 0

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name)

      try {
        if (entry.isDirectory()) {
          folders++
          const result = calculateFolderSizeNode(fullPath)
          size += result.size
          files += result.files
          folders += result.folders
        } else if (entry.isFile()) {
          files++
          const stats = fs.statSync(fullPath)
          size += stats.size
        }
      } catch (err) {
        // Skip inaccessible files
      }
    }
  } catch (err) {
    console.error(`Error reading directory ${dirPath}:`, err)
  }

  return { size, files, folders }
}

// Alias for backwards compatibility
const calculateFolderSize = calculateFolderSizeNode

// Check if cache is valid
const isCacheValid = (dirPath: string): boolean => {
  const entry = scanCache.get(dirPath)
  if (!entry) return false
  return Date.now() - entry.timestamp < CACHE_TTL
}

// Get from cache
const getFromCache = (dirPath: string): ScanResult | null => {
  if (isCacheValid(dirPath)) {
    return scanCache.get(dirPath)?.result || null
  }
  return null
}

// Save to cache
const saveToCache = (dirPath: string, result: ScanResult): void => {
  scanCache.set(dirPath, {
    result,
    timestamp: Date.now()
  })
}

// Scan directory with native folder size calculation
const scanDirectoryWithSizes = (
  dirPath: string,
  mainWindow: BrowserWindow | null = null,
  fullScan: boolean = false
): { nodes: FileNode[], totalSize: number, totalFiles: number, totalFolders: number } => {
  const nodes: FileNode[] = []
  let totalSize = 0
  let totalFiles = 0
  let totalFolders = 0

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name)

      try {
        if (entry.isDirectory()) {
          totalFolders++
          const stats = fs.statSync(fullPath)

          // Get folder info - use native API for quick mode
          let folderSize = 0
          let childCount = 0
          
          if (fullScan) {
            // Full scan: use Node.js recursive calculation
            const sizeResult = calculateFolderSizeNode(fullPath)
            folderSize = sizeResult.size
            totalFiles += sizeResult.files
            totalFolders += sizeResult.folders
            // Approximate child count
            childCount = sizeResult.files + sizeResult.folders
          } else {
            // Quick mode: use native API (instant for Windows/macOS)
            folderSize = getFolderSizeNative(fullPath)
            childCount = getFolderItemCount(fullPath)
            
            // If native API returns 0, fallback to Node.js estimation
            if (folderSize === 0 && childCount > 0) {
              // Try with Node.js for a quick estimate (limited depth)
              const quickSize = calculateFolderSizeNode(fullPath)
              folderSize = quickSize.size
              totalFiles += quickSize.files
              totalFolders += quickSize.folders
              childCount = quickSize.files + quickSize.folders
            } else {
              // Estimate: assume roughly equal files/folders
              totalFiles += Math.floor(childCount * 0.7)
              totalFolders += Math.ceil(childCount * 0.3)
            }
          }

          nodes.push({
            name: entry.name,
            path: fullPath,
            size: folderSize,
            type: 'folder',
            fileType: 'folder',
            modifiedAt: stats.mtime.toISOString(),
            childCount
          })

          totalSize += folderSize

        } else if (entry.isFile()) {
          totalFiles++
          const stats = fs.statSync(fullPath)
          const ext = path.extname(entry.name)

          nodes.push({
            name: entry.name,
            path: fullPath,
            size: stats.size,
            type: 'file',
            extension: ext,
            fileType: getFileType(ext),
            modifiedAt: stats.mtime.toISOString()
          })

          totalSize += stats.size
        }

        // Send progress update
        if (mainWindow) {
          const progress: ProgressInfo = {
            scanned: totalFiles + totalFolders,
            currentPath: fullPath,
            isComplete: false
          }
          mainWindow.webContents.send('scan-progress', progress)
        }

      } catch (err) {
        console.error(`Error accessing ${fullPath}:`, err)
      }
    }
  } catch (err) {
    console.error(`Error reading directory ${dirPath}:`, err)
  }

  return { nodes, totalSize, totalFiles, totalFolders }
}

// IPC Handlers
ipcMain.handle('select-directory', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory']
  })

  if (result.canceled || result.filePaths.length === 0) {
    return null
  }

  return result.filePaths[0]
})

// Clear cache
ipcMain.handle('clear-cache', async () => {
  scanCache.clear()
  return true
})

// Scan directory (quick mode: with caching)
ipcMain.handle('scan-directory', async (event, dirPath: string) => {
  // Check cache first
  const cached = getFromCache(dirPath)
  if (cached) {
    console.log(`[Cache] Using cached result for: ${dirPath}`)
    return cached
  }

  const mainWindow = BrowserWindow.fromWebContents(event.sender)

  // Quick scan: current level + native folder size API
  const { nodes, totalSize, totalFiles, totalFolders } = scanDirectoryWithSizes(dirPath, mainWindow, false)

  // Send completion progress
  if (mainWindow) {
    mainWindow.webContents.send('scan-progress', {
      scanned: totalFiles + totalFolders,
      currentPath: dirPath,
      isComplete: true
    })
  }

  const result: ScanResult = {
    rootPath: dirPath,
    totalSize,
    totalFiles,
    totalFolders,
    nodes
  }

  // Save to cache
  saveToCache(dirPath, result)

  return result
})

// Scan directory (full mode: complete recursive scan)
ipcMain.handle('scan-directory-full', async (event, dirPath: string) => {
  // Check cache first (full scans are also cached)
  const cached = getFromCache(dirPath)
  if (cached) {
    console.log(`[Cache] Using cached result for: ${dirPath}`)
    return cached
  }

  const mainWindow = BrowserWindow.fromWebContents(event.sender)

  // Full scan: complete recursive scan using Node.js
  const { nodes, totalSize, totalFiles, totalFolders } = scanDirectoryWithSizes(dirPath, mainWindow, true)

  // Send completion progress
  if (mainWindow) {
    mainWindow.webContents.send('scan-progress', {
      scanned: totalFiles + totalFolders,
      currentPath: dirPath,
      isComplete: true
    })
  }

  const result: ScanResult = {
    rootPath: dirPath,
    totalSize,
    totalFiles,
    totalFolders,
    nodes
  }

  // Save to cache
  saveToCache(dirPath, result)

  return result
})

// Create window
const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    title: 'Directory Looker'
  })

  // Load the app
  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// Text file extensions that can be viewed
const TEXT_FILE_EXTENSIONS = [
  '.txt', '.md', '.json', '.xml', '.yaml', '.yml', '.toml', '.ini', '.env',
  '.conf', '.config', '.js', '.ts', '.jsx', '.tsx', '.py', '.java', '.c',
  '.cpp', '.h', '.hpp', '.go', '.rs', '.rb', '.php', '.swift', '.kt', '.cs',
  '.html', '.css', '.scss', '.sass', '.less', '.vue', '.svelte', '.sh',
  '.bash', '.zsh', '.ps1', '.bat', '.cmd', '.log', '.gitignore', '.env.example',
  '.editorconfig', '.eslintrc', '.prettierrc', '.lock', '.properties'
]

// Read text file content
ipcMain.handle('read-text-file', async (_event, filePath: string) => {
  try {
    const ext = path.extname(filePath).toLowerCase()
    
    // Check if it's a text file
    if (!TEXT_FILE_EXTENSIONS.includes(ext)) {
      return { success: false, error: '不支持的文件类型' }
    }
    
    // Check file size (limit to 1MB)
    const stats = fs.statSync(filePath)
    if (stats.size > 1024 * 1024) {
      return { success: false, error: '文件过大（超过 1MB）' }
    }
    
    // Read file content
    const content = fs.readFileSync(filePath, 'utf-8')
    return { success: true, content }
  } catch (err: any) {
    return { success: false, error: err.message || '读取文件失败' }
  }
})

// Force read any file as text (skip extension check)
ipcMain.handle('force-read-text-file', async (_event, filePath: string) => {
  try {
    // Check file size (limit to 2MB)
    const stats = fs.statSync(filePath)
    if (stats.size > 2 * 1024 * 1024) {
      return { success: false, error: '文件过大（超过 2MB）' }
    }
    
    // Try to read file content as utf-8
    let content: string
    try {
      content = fs.readFileSync(filePath, 'utf-8')
    } catch {
      // If utf-8 fails, try latin1 as fallback
      try {
        const buffer = fs.readFileSync(filePath)
        content = buffer.toString('latin1')
      } catch (err: any) {
        return { success: false, error: '无法解码文件内容' }
      }
    }
    
    return { success: true, content }
  } catch (err: any) {
    return { success: false, error: err.message || '读取文件失败' }
  }
})

// Delete file or folder
ipcMain.handle('delete-item', async (_event, itemPath: string) => {
  try {
    const stats = fs.statSync(itemPath)
    
    if (stats.isDirectory()) {
      // Recursively delete folder
      fs.rmSync(itemPath, { recursive: true, force: true })
    } else {
      // Delete file
      fs.unlinkSync(itemPath)
    }
    
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || '删除失败' }
  }
})

// Spreadsheet file extensions
const SPREADSHEET_EXTENSIONS = ['.xlsx', '.xls', '.csv']

// Read spreadsheet file (Excel/CSV)
ipcMain.handle('read-spreadsheet-file', async (_event, filePath: string) => {
  try {
    const ext = path.extname(filePath).toLowerCase()
    const stats = fs.statSync(filePath)
    
    // Limit file size to 10MB
    if (stats.size > 10 * 1024 * 1024) {
      return { success: false, error: '文件过大（超过 10MB）' }
    }
    
    // Check if it's a supported spreadsheet file
    if (!SPREADSHEET_EXTENSIONS.includes(ext)) {
      return { success: false, error: '不支持的文件类型' }
    }
    
    let data: { headers: string[], rows: string[][] }
    let sheetNames: string[] | undefined
    
    if (ext === '.csv') {
      // CSV parsing
      const content = fs.readFileSync(filePath, 'utf-8')
      const Papa = require('papaparse')
      const result = Papa.parse(content, { 
        header: false, 
        skipEmptyLines: true,
        encoding: 'utf-8'
      })
      
      if (!result.data || result.data.length === 0) {
        return { success: false, error: '文件为空或解析失败' }
      }
      
      data = {
        headers: result.data[0] || [],
        rows: result.data.slice(1).map((row: any) => 
          Array.isArray(row) ? row : []
        )
      }
    } else if (['.xlsx', '.xls'].includes(ext)) {
      // Excel parsing
      const XLSX = require('xlsx')
      const buffer = fs.readFileSync(filePath)
      const workbook = XLSX.read(buffer, { 
        type: 'buffer',
        cellDates: true,
        cellNF: false,
        cellText: false
      })
      
      sheetNames = workbook.SheetNames
      
      // Get first sheet
      const sheetName = workbook.SheetNames[0]
      const worksheet = workbook.Sheets[sheetName]
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' })
      
      if (!jsonData || jsonData.length === 0) {
        return { success: false, error: '工作表为空' }
      }
      
      // Convert all values to string for display
      data = {
        headers: (jsonData[0] || []).map((cell: any) => 
          cell === null || cell === undefined ? '' : String(cell)
        ),
        rows: jsonData.slice(1).map((row: any) => 
          Array.isArray(row) ? row.map((cell: any) => 
            cell === null || cell === undefined ? '' : String(cell)
          ) : []
        )
      }
    } else {
      return { success: false, error: '不支持的文件类型' }
    }
    
    // Limit rows to prevent UI freeze (max 10000 rows)
    const maxRows = 10000
    const limitedRows = data.rows.slice(0, maxRows)
    const truncated = data.rows.length > maxRows
    
    return { 
      success: true, 
      data: {
        headers: data.headers,
        rows: limitedRows
      },
      sheetNames,
      truncated,
      totalRows: data.rows.length
    }
  } catch (err: any) {
    console.error('Error reading spreadsheet:', err)
    return { success: false, error: err.message || '解析文件失败' }
  }
})

// Read specific sheet from spreadsheet file
ipcMain.handle('read-spreadsheet-sheet', async (_event, filePath: string, sheetName: string) => {
  try {
    const ext = path.extname(filePath).toLowerCase()
    const stats = fs.statSync(filePath)
    
    // Limit file size to 10MB
    if (stats.size > 10 * 1024 * 1024) {
      return { success: false, error: '文件过大（超过 10MB）' }
    }
    
    // Check if it's a supported spreadsheet file
    if (!SPREADSHEET_EXTENSIONS.includes(ext)) {
      return { success: false, error: '不支持的文件类型' }
    }
    
    if (['.xlsx', '.xls'].includes(ext)) {
      const XLSX = require('xlsx')
      const buffer = fs.readFileSync(filePath)
      const workbook = XLSX.read(buffer, { 
        type: 'buffer',
        cellDates: true,
        cellNF: false,
        cellText: false
      })
      
      // Check if sheet exists
      if (!workbook.SheetNames.includes(sheetName)) {
        return { success: false, error: '工作表不存在' }
      }
      
      const worksheet = workbook.Sheets[sheetName]
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' })
      
      if (!jsonData || jsonData.length === 0) {
        return { success: false, error: '工作表为空' }
      }
      
      // Convert all values to string for display
      const data = {
        headers: (jsonData[0] || []).map((cell: any) => 
          cell === null || cell === undefined ? '' : String(cell)
        ),
        rows: jsonData.slice(1).map((row: any) => 
          Array.isArray(row) ? row.map((cell: any) => 
            cell === null || cell === undefined ? '' : String(cell)
          ) : []
        )
      }
      
      // Limit rows to prevent UI freeze (max 10000 rows)
      const maxRows = 10000
      const limitedRows = data.rows.slice(0, maxRows)
      const truncated = data.rows.length > maxRows
      
      return { 
        success: true, 
        data: {
          headers: data.headers,
          rows: limitedRows
        },
        sheetName,
        truncated,
        totalRows: data.rows.length
      }
    } else {
      return { success: false, error: 'CSV 文件不支持按页签读取' }
    }
  } catch (err: any) {
    console.error('Error reading spreadsheet sheet:', err)
    return { success: false, error: err.message || '解析文件失败' }
  }
})

// Image file extensions
const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.svg', '.ico']

// Read image file and return as data URL
ipcMain.handle('read-image-file', async (_event, filePath: string) => {
  try {
    const ext = path.extname(filePath).toLowerCase()
    const stats = fs.statSync(filePath)
    
    // Limit file size to 20MB
    if (stats.size > 20 * 1024 * 1024) {
      return { success: false, error: '图片过大（超过 20MB）' }
    }
    
    // Check if it's a supported image file
    if (!IMAGE_EXTENSIONS.includes(ext)) {
      return { success: false, error: '不支持的图片格式' }
    }
    
    // Read file and convert to base64 data URL
    const buffer = fs.readFileSync(filePath)
    const base64 = buffer.toString('base64')
    
    // Determine MIME type
    let mimeType = 'image/png'
    if (ext === '.jpg' || ext === '.jpeg') {
      mimeType = 'image/jpeg'
    } else if (ext === '.gif') {
      mimeType = 'image/gif'
    } else if (ext === '.bmp') {
      mimeType = 'image/bmp'
    } else if (ext === '.webp') {
      mimeType = 'image/webp'
    } else if (ext === '.svg') {
      mimeType = 'image/svg+xml'
    } else if (ext === '.ico') {
      mimeType = 'image/x-icon'
    }
    
    const dataUrl = `data:${mimeType};base64,${base64}`
    
    // Get image dimensions
    let width: number | undefined
    let height: number | undefined
    
    try {
      // Use image-size package to get dimensions
      const imageSize = require('image-size')
      const dimensions = imageSize.imageSize(buffer)
      width = dimensions.width
      height = dimensions.height
    } catch (dimErr) {
      console.error('Error getting image dimensions:', dimErr)
      // Continue without dimensions
    }
    
    return { success: true, dataUrl, width, height }
  } catch (err: any) {
    console.error('Error reading image:', err)
    return { success: false, error: err.message || '读取图片失败' }
  }
})