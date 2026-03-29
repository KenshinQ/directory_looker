import { useState, useEffect, useMemo, useCallback } from 'react'
import { Button, Table, Radio, Select, Progress, Breadcrumb, Space, Typography, message, Modal, Tabs, Input } from 'antd'
import { FolderOpenOutlined, FolderOutlined, HomeOutlined, FileTextOutlined, DeleteOutlined, ExclamationCircleOutlined, FileExcelOutlined, ArrowLeftOutlined, FileImageOutlined } from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import { FileNode, ScanResult, ProgressInfo, FileType } from './types'
import { formatSize, formatNumber } from './utils/formatSize'
import { FileIcon, getFileTypeName, getFileColor } from './utils/fileIcons'
import JSON5 from 'json5'

const { Text } = Typography

const SIZE_FILTERS = [
  { label: '全部', value: 0 },
  { label: '> 1 MB', value: 1024 * 1024 },
  { label: '> 10 MB', value: 10 * 1024 * 1024 },
  { label: '> 50 MB', value: 50 * 1024 * 1024 },
  { label: '> 100 MB', value: 100 * 1024 * 1024 },
  { label: '> 500 MB', value: 500 * 1024 * 1024 },
  { label: '> 1 GB', value: 1024 * 1024 * 1024 },
]

type SortField = 'name' | 'size'

const TEXT_FILE_EXTENSIONS = [
  '.txt', '.md', '.json', '.xml', '.yaml', '.yml', '.toml', '.ini', '.env',
  '.conf', '.config', '.js', '.ts', '.jsx', '.tsx', '.py', '.java', '.c',
  '.cpp', '.h', '.hpp', '.go', '.rs', '.rb', '.php', '.swift', '.kt', '.cs',
  '.html', '.css', '.scss', '.sass', '.less', '.vue', '.svelte', '.sh',
  '.bash', '.zsh', '.ps1', '.bat', '.cmd', '.log', '.gitignore', '.env.example',
  '.editorconfig', '.eslintrc', '.prettierrc', '.lock', '.properties'
]

const SPREADSHEET_EXTENSIONS = ['.xlsx', '.xls', '.csv']

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.svg', '.ico']

// 检测并格式化JSON内容
const formatJsonContent = (content: string): { formatted: string; isJson: boolean } => {
  try {
    const parsed = JSON5.parse(content)
    return {
      formatted: JSON.stringify(parsed, null, 2),
      isJson: true
    }
  } catch {
    return { formatted: content, isJson: false }
  }
}

const isTextFile = (file: FileNode): boolean => {
  if (file.type !== 'file') return false
  const ext = (file.extension || '').toLowerCase()
  return TEXT_FILE_EXTENSIONS.includes(ext)
}

const isSpreadsheetFile = (file: FileNode): boolean => {
  if (file.type !== 'file') return false
  const ext = (file.extension || '').toLowerCase()
  return SPREADSHEET_EXTENSIONS.includes(ext)
}

const isImageFile = (file: FileNode): boolean => {
  if (file.type !== 'file') return false
  const ext = (file.extension || '').toLowerCase()
  return IMAGE_EXTENSIONS.includes(ext)
}

function App() {
  const [currentPath, setCurrentPath] = useState<string>('')
  const [pathHistory, setPathHistory] = useState<string[]>([])
  const [scanResult, setScanResult] = useState<ScanResult | null>(null)
  const [isScanning, setIsScanning] = useState(false)
  const [progress, setProgress] = useState<ProgressInfo | null>(null)
  const [sortField, setSortField] = useState<SortField>('name')
  const [sortOrder, setSortOrder] = useState<'ascend' | 'descend'>('ascend')
  const [sizeFilter, setSizeFilter] = useState<number>(0)
  const [searchText, setSearchText] = useState('')
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; node: FileNode } | null>(null)
  const [viewerContent, setViewerContent] = useState<{ name: string; content: string; isJson: boolean } | null>(null)
  const [viewerLoading, setViewerLoading] = useState(false)
  const [spreadsheetContent, setSpreadsheetContent] = useState<{ 
    name: string
    path: string
    data: { headers: string[], rows: string[][] }
    sheetNames?: string[]
    currentSheet?: string
    truncated?: boolean
    totalRows?: number
  } | null>(null)
  const [spreadsheetLoading, setSpreadsheetLoading] = useState(false)
  const [spreadsheetSearchText, setSpreadsheetSearchText] = useState('')
  const [activeSheet, setActiveSheet] = useState<string>('')
  const [imageContent, setImageContent] = useState<{ name: string; path: string; dataUrl: string; width?: number; height?: number; modifiedAt?: string } | null>(null)
  const [imageLoading, setImageLoading] = useState(false)
  const [deleteModalVisible, setDeleteModalVisible] = useState(false)
  const [deletingItem, setDeletingItem] = useState<FileNode | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  
  // 本地缓存：保存每个目录的扫描结果，避免返回时重新扫描
  const [scanCache, setScanCache] = useState<Map<string, ScanResult>>(new Map())
  
  // 页面栈：管理视图导航（'list' | 'textViewer' | 'spreadsheetViewer'）
  const [pageStack, setPageStack] = useState<string[]>(['list'])
  
  // 当前页面
  const currentPage = pageStack[pageStack.length - 1]
  
  // 页面导航函数
  const navigateTo = useCallback((page: string) => {
    setPageStack(prev => [...prev, page])
  }, [])
  
  const navigateBack = useCallback(() => {
    if (pageStack.length <= 1) return
    
    const newStack = pageStack.slice(0, -1)
    setPageStack(newStack)
    
    // 恢复列表页时，确保 currentPath 正确
    const prevPage = newStack[newStack.length - 1]
    if (prevPage === 'list' && scanResult) {
      // 保持在当前目录
    }
  }, [pageStack])

  const currentNodes = useMemo(() => {
    if (!scanResult) return []
    return scanResult.nodes
  }, [scanResult])

  const displayNodes = useMemo(() => {
    let nodes = [...currentNodes]
    if (sizeFilter > 0) {
      nodes = nodes.filter(node => node.size >= sizeFilter)
    }
    if (searchText) {
      const text = searchText.toLowerCase()
      nodes = nodes.filter(node => node.name.toLowerCase().includes(text))
    }
    nodes.sort((a, b) => {
      if (a.type === 'folder' && b.type !== 'folder') return -1
      if (a.type !== 'folder' && b.type === 'folder') return 1
      if (sortField === 'name') {
        return sortOrder === 'ascend' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
      } else {
        return sortOrder === 'ascend' ? a.size - b.size : b.size - a.size
      }
    })
    return nodes
  }, [currentNodes, sizeFilter, searchText, sortField, sortOrder])

  // 表格数据过滤（模糊搜索任意列）
  const filteredSpreadsheetData = useMemo(() => {
    if (!spreadsheetContent || !spreadsheetSearchText) {
      return spreadsheetContent?.data.rows || []
    }
    const searchLower = spreadsheetSearchText.toLowerCase()
    return spreadsheetContent.data.rows.filter(row =>
      row.some(cell => String(cell).toLowerCase().includes(searchLower))
    )
  }, [spreadsheetContent, spreadsheetSearchText])

  const handleSelectDirectory = async () => {
    try {
      const dirPath = await window.electronAPI.selectDirectory()
      if (!dirPath) return
      await window.electronAPI.clearCache()
      setCurrentPath(dirPath)
      setPathHistory([dirPath])
      await scanDirectory(dirPath)
    } catch (error) {
      message.error('选择目录失败')
    }
  }

  const scanDirectory = async (dirPath: string, useCache: boolean = true) => {
    // 尝试从本地缓存获取
    if (useCache && scanCache.has(dirPath)) {
      const cached = scanCache.get(dirPath)
      if (cached) {
        setScanResult(cached)
        return
      }
    }
    setIsScanning(true)
    setProgress({ scanned: 0, currentPath: dirPath, isComplete: false })
    try {
      const result = await window.electronAPI.scanDirectory(dirPath)
      setScanResult(result)
      // 保存到本地缓存
      setScanCache(prev => new Map(prev).set(dirPath, result))
    } catch (error) {
      message.error('扫描目录失败')
    } finally {
      setIsScanning(false)
      setProgress(null)
    }
  }

  const scanDirectoryFull = async (dirPath: string, useCache: boolean = true) => {
    // 尝试从本地缓存获取
    if (useCache && scanCache.has(dirPath)) {
      const cached = scanCache.get(dirPath)
      if (cached) {
        setScanResult(cached)
        return
      }
    }
    setIsScanning(true)
    setProgress({ scanned: 0, currentPath: dirPath, isComplete: false })
    try {
      const result = await window.electronAPI.scanDirectoryFull(dirPath)
      setScanResult(result)
      // 保存到本地缓存
      setScanCache(prev => new Map(prev).set(dirPath, result))
    } catch (error) {
      message.error('扫描目录失败')
    } finally {
      setIsScanning(false)
      setProgress(null)
    }
  }

  useEffect(() => {
    window.electronAPI.onScanProgress((progress: ProgressInfo) => {
      setProgress(progress)
    })
    return () => {
      window.electronAPI.removeScanProgressListener()
    }
  }, [])

  const handleFolderClick = useCallback(async (node: FileNode) => {
    if (node.type !== 'folder') return
    setCurrentPath(node.path)
    setPathHistory(prev => [...prev, node.path])
    await scanDirectoryFull(node.path)
  }, [])

  const handleBreadcrumbClick = async (index: number) => {
    const newHistory = pathHistory.slice(0, index + 1)
    const targetPath = newHistory[newHistory.length - 1]
    setPathHistory(newHistory)
    setCurrentPath(targetPath)
    if (index === 0) {
      await scanDirectory(targetPath)
    } else {
      await scanDirectoryFull(targetPath)
    }
  }

  const handleContextMenu = useCallback((e: React.MouseEvent, node: FileNode) => {
    e.preventDefault()
    setContextMenu({ x: e.clientX, y: e.clientY, node })
  }, [])

  const closeContextMenu = useCallback(() => {
    setContextMenu(null)
  }, [])

  const handleOpenFile = useCallback(async (node: FileNode) => {
    closeContextMenu()
    
    // 判断文件类型：表格文件用表格预览，文本文件用文本查看器
    if (isSpreadsheetFile(node)) {
      // 打开表格预览
      setSpreadsheetLoading(true)
      setSpreadsheetContent(null)
      try {
        const result = await window.electronAPI.readSpreadsheetFile(node.path)
        if (result.success && result.data) {
          const firstSheet = result.sheetNames?.[0] || ''
          setActiveSheet(firstSheet)
          setSpreadsheetContent({
            name: node.name,
            path: node.path,
            data: result.data,
            sheetNames: result.sheetNames,
            currentSheet: firstSheet,
            truncated: result.truncated,
            totalRows: result.totalRows
          })
          navigateTo('spreadsheetViewer')
          if (result.truncated) {
            message.warning(`文件较大，仅显示前 ${result.totalRows} 行中的 10000 行`)
          }
        } else {
          message.error(result.error || '读取文件失败')
          setSpreadsheetContent(null)
        }
      } catch (err) {
        message.error('读取文件失败')
        setSpreadsheetContent(null)
      } finally {
        setSpreadsheetLoading(false)
      }
    } else if (isTextFile(node)) {
      // 打开文本文件
      setViewerLoading(true)
      setViewerContent({ name: node.name, content: '', isJson: false })
      try {
        const result = await window.electronAPI.readTextFile(node.path)
        if (result.success && result.content !== undefined) {
          // 检测是否为JSON文件并格式化
          const isJson = node.extension?.toLowerCase() === '.json'
          const { formatted, isJson: validJson } = isJson ? formatJsonContent(result.content) : { formatted: result.content, isJson: false }
          setViewerContent({ name: node.name, content: formatted, isJson: validJson })
          navigateTo('textViewer')
        } else {
          message.error(result.error || '读取文件失败')
          setViewerContent(null)
        }
      } catch (err) {
        message.error('读取文件失败')
        setViewerContent(null)
      } finally {
        setViewerLoading(false)
      }
    } else if (isImageFile(node)) {
      // 打开图片文件
      setImageLoading(true)
      setImageContent(null)
      try {
        const result = await window.electronAPI.readImageFile(node.path)
        if (result.success && result.dataUrl) {
          setImageContent({ 
            name: node.name, 
            path: node.path, 
            dataUrl: result.dataUrl,
            width: result.width,
            height: result.height,
            modifiedAt: node.modifiedAt
          })
          navigateTo('imageViewer')
        } else {
          message.error(result.error || '读取图片失败')
          setImageContent(null)
        }
      } catch (err) {
        message.error('读取图片失败')
        setImageContent(null)
      } finally {
        setImageLoading(false)
      }
    }
  }, [closeContextMenu, navigateTo])

  const closeSpreadsheetViewer = useCallback(() => {
    setSpreadsheetContent(null)
    setSpreadsheetLoading(false)
    setActiveSheet('')
    setSpreadsheetSearchText('')
    navigateBack()
  }, [navigateBack])

  const handleSheetChange = useCallback(async (sheetName: string) => {
    if (!spreadsheetContent) return
    
    setActiveSheet(sheetName)
    setSpreadsheetLoading(true)
    
    try {
      const result = await window.electronAPI.readSpreadsheetSheet(spreadsheetContent.path, sheetName)
      if (result.success && result.data) {
        const newContent = {
          ...spreadsheetContent,
          data: result.data,
          currentSheet: result.sheetName || sheetName,
          truncated: result.truncated,
          totalRows: result.totalRows
        }
        setSpreadsheetContent(newContent)
        if (result.truncated) {
          message.warning(`文件较大，仅显示前 ${result.totalRows} 行中的 10000 行`)
        }
      } else {
        message.error(result.error || '读取工作表失败')
      }
    } catch (err) {
      message.error('读取工作表失败')
    } finally {
      setSpreadsheetLoading(false)
    }
  }, [spreadsheetContent])

  const handleForceOpenFile = useCallback(async (node: FileNode) => {
    if (node.type !== 'file') return
    closeContextMenu()
    setViewerLoading(true)
    setViewerContent({ name: node.name, content: '', isJson: false })
    try {
      const result = await window.electronAPI.forceReadTextFile(node.path)
      if (result.success && result.content !== undefined) {
        // 检测是否为JSON文件并格式化
        const isJson = node.extension?.toLowerCase() === '.json'
        const { formatted, isJson: validJson } = isJson ? formatJsonContent(result.content) : { formatted: result.content, isJson: false }
        setViewerContent({ name: node.name, content: formatted, isJson: validJson })
      } else {
        message.error(result.error || '读取文件失败')
        setViewerContent(null)
      }
    } catch (err) {
      message.error('读取文件失败')
      setViewerContent(null)
    } finally {
      setViewerLoading(false)
    }
  }, [closeContextMenu])

  const handleDeleteItem = useCallback((node: FileNode) => {
    if (!node) return
    closeContextMenu()
    setDeletingItem(node)
    setDeleteModalVisible(true)
  }, [closeContextMenu])

  const closeDeleteModal = useCallback(() => {
    setDeleteModalVisible(false)
    setDeletingItem(null)
  }, [])

  const handleDeleteConfirm = useCallback(async () => {
    if (!deletingItem || !scanResult) return
    setDeleteLoading(true)
    try {
      const result = await window.electronAPI.deleteItem(deletingItem.path)
      if (result.success) {
        message.success('删除成功')
        
        // 直接从列表中移除已删除项，不重新扫描
        const newNodes = scanResult.nodes.filter(node => node.path !== deletingItem.path)
        const newTotalSize = scanResult.totalSize - deletingItem.size
        const newTotalFiles = deletingItem.type === 'file' ? scanResult.totalFiles - 1 : scanResult.totalFiles
        const newTotalFolders = deletingItem.type === 'folder' ? scanResult.totalFolders - 1 : scanResult.totalFolders
        
        setScanResult({
          ...scanResult,
          nodes: newNodes,
          totalSize: Math.max(0, newTotalSize),
          totalFiles: Math.max(0, newTotalFiles),
          totalFolders: Math.max(0, newTotalFolders)
        })
      } else {
        message.error(result.error || '删除失败')
      }
    } catch (err) {
      message.error('删除失败')
    } finally {
      setDeleteLoading(false)
      setDeleteModalVisible(false)
      setDeletingItem(null)
    }
  }, [deletingItem, scanResult])

  const closeViewer = useCallback(() => {
    setViewerContent(null)
    setViewerLoading(false)
    navigateBack()
  }, [navigateBack])

  const handleTableRow = (record: FileNode) => ({
    onContextMenu: (e: React.MouseEvent) => handleContextMenu(e, record),
  })

  const handleTableChange = (_pagination: any, _filters: any, sorter: any) => {
    if (sorter && sorter.field) {
      const field = sorter.field as SortField
      const order = sorter.order === 'descend' ? 'descend' : 'ascend'
      setSortField(field)
      setSortOrder(order)
    }
  }

  const columns: ColumnsType<FileNode> = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
      width: '40%',
      render: (name: string, record: FileNode) => {
        const handleClick = () => {
          if (record.type === 'folder') {
            handleFolderClick(record)
          } else if (record.type === 'file') {
            // 文件：根据文件类型打开
            if (isSpreadsheetFile(record) || isTextFile(record) || isImageFile(record)) {
              handleOpenFile(record)
            } else {
              // 其他文件类型强制以文本打开
              handleForceOpenFile(record)
            }
          }
        }
        
        return (
          <Space>
            <FileIcon type={record.fileType as FileType} />
            <Text
              className={`file-name ${record.type === 'folder' ? 'folder-row' : ''}`}
              onClick={handleClick}
              style={{ 
                cursor: 'pointer',
                color: record.type === 'folder' ? undefined : getFileColor(record.fileType as FileType)
              }}
            >
              {name}
              {record.type === 'folder' && record.childCount !== undefined && (
                <Text type="secondary" style={{ fontSize: 12, marginLeft: 8 }}>
                  ({record.childCount})
                </Text>
              )}
            </Text>
          </Space>
        )
      },
    },
    {
      title: '大小',
      dataIndex: 'size',
      key: 'size',
      width: '15%',
      align: 'right',
      sorter: true,
      render: (size: number) => <span className="size-cell">{formatSize(size)}</span>,
    },
    {
      title: '类型',
      dataIndex: 'fileType',
      key: 'fileType',
      width: '15%',
      render: (fileType: string) => getFileTypeName(fileType as FileType),
    },
    {
      title: '修改时间',
      dataIndex: 'modifiedAt',
      key: 'modifiedAt',
      width: '20%',
      render: (dateStr: string) => new Date(dateStr).toLocaleString('zh-CN'),
    },
  ]

  return (
    <div className="app-container">
      <div className="header">
        <Button type="primary" icon={<FolderOpenOutlined />} onClick={handleSelectDirectory}>
          选择文件夹
        </Button>
        {currentPath && (
          <Breadcrumb
            className="header-path"
            items={pathHistory.map((p, index) => ({
              title: index === 0 ? (
                <Space><HomeOutlined />根目录</Space>
              ) : p.split(/[/\\]/).pop(),
              onClick: () => handleBreadcrumbClick(index)
            }))}
          />
        )}
      </div>

      {currentPage === 'list' && (
        <>
          <div className="toolbar">
            <div className="toolbar-group">
              <span className="toolbar-label">排序:</span>
              <Radio.Group value={sortField} onChange={(e) => setSortField(e.target.value)} optionType="button" buttonStyle="solid" size="small">
                <Radio.Button value="name">名称</Radio.Button>
                <Radio.Button value="size">大小</Radio.Button>
              </Radio.Group>
              <Radio.Group value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} size="small">
                <Radio.Button value="ascend">↑ 升序</Radio.Button>
                <Radio.Button value="descend">↓ 降序</Radio.Button>
              </Radio.Group>
            </div>
            <div className="toolbar-group">
              <span className="toolbar-label">过滤:</span>
              <Select value={sizeFilter} onChange={setSizeFilter} style={{ width: 120 }} options={SIZE_FILTERS} size="small" />
            </div>
            <div className="toolbar-group" style={{ marginLeft: 'auto' }}>
              <span className="toolbar-label">搜索:</span>
              <Input.Search 
                placeholder="搜索文件名..." 
                style={{ width: 200 }} 
                allowClear 
                value={searchText}
                onSearch={setSearchText} 
                onChange={(e) => setSearchText(e.target.value)} 
                size="small" 
              />
            </div>
          </div>

          <div className="file-table-container">
            {displayNodes.length > 0 ? (
              <Table
                columns={columns}
                dataSource={displayNodes}
                rowKey="path"
                onRow={handleTableRow}
                onChange={handleTableChange}
                pagination={{ pageSize: 50, showSizeChanger: true, showTotal: (total) => `共 ${formatNumber(total)} 项` }}
                size="middle"
              />
            ) : (
              <div className="empty-container">
                <FolderOutlined className="empty-icon" />
                <div className="empty-text">{currentPath ? '该目录下没有文件' : '请选择文件夹开始扫描'}</div>
              </div>
            )}
          </div>

          {scanResult && (
            <div className="status-bar">
              <span>总计: {formatNumber(scanResult.totalFiles)} 个文件, {formatNumber(scanResult.totalFolders)} 个文件夹</span>
              <span>总大小: {formatSize(scanResult.totalSize)}</span>
            </div>
          )}
        </>
      )}

      {isScanning && progress && (
        <div className="progress-container">
          <div className="progress-card">
            <div className="progress-title">正在扫描...</div>
            <Progress percent={100} status="active" showInfo={false} strokeColor={{ from: '#108ee9', to: '#87d068' }} />
            <div className="progress-path">已扫描: {formatNumber(progress.scanned)} 个项目</div>
            <div className="progress-path" title={progress.currentPath}>当前: {progress.currentPath}</div>
          </div>
        </div>
      )}

      {contextMenu && (
        <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onClick={(e) => e.stopPropagation()}>
          {contextMenu.node.type === 'file' && (
            <>
              {isTextFile(contextMenu.node) || isSpreadsheetFile(contextMenu.node) ? (
                <div className="context-menu-item" onClick={() => handleOpenFile(contextMenu.node)}>
                  {isSpreadsheetFile(contextMenu.node) ? <FileExcelOutlined /> : <FileTextOutlined />} 打开文件
                </div>
              ) : (
                <div className="context-menu-item disabled"><FileTextOutlined /> 打开文件</div>
              )}
              <div className="context-menu-item" onClick={() => handleForceOpenFile(contextMenu.node)}><FileTextOutlined /> 强制以文本打开</div>
            </>
          )}
          <div className="context-menu-item" onClick={() => handleDeleteItem(contextMenu.node)}><DeleteOutlined /> 删除</div>
        </div>
      )}

      {currentPage === 'textViewer' && viewerContent && (
        <div className="viewer-page">
          <div className="viewer-header">
            <Button 
              type="text" 
              icon={<ArrowLeftOutlined />} 
              onClick={closeViewer}
              style={{ marginRight: 8 }}
            >
              返回
            </Button>
            <div className="viewer-title"><FileTextOutlined /> {viewerContent.name}</div>
          </div>
          <div className="viewer-content viewer-page-content">
            {viewerLoading ? <div className="viewer-error">加载中...</div> : <pre className="viewer-code">{viewerContent.content}</pre>}
          </div>
        </div>
      )}

      {currentPage === 'spreadsheetViewer' && spreadsheetContent && (
        <div className="viewer-page">
          <div className="viewer-header">
            <Button 
              type="text" 
              icon={<ArrowLeftOutlined />} 
              onClick={closeSpreadsheetViewer}
              style={{ marginRight: 8 }}
            >
              返回
            </Button>
            <div className="viewer-title"><FileExcelOutlined /> {spreadsheetContent.name}</div>
          </div>
          <div className="viewer-content viewer-page-content spreadsheet-page-content">
            {spreadsheetLoading ? (
              <div className="viewer-loading">加载中...</div>
            ) : (
              <>
                {spreadsheetContent.sheetNames && spreadsheetContent.sheetNames.length > 1 && (
                  <Tabs 
                    activeKey={activeSheet} 
                    onChange={handleSheetChange}
                    items={spreadsheetContent.sheetNames.map(name => ({
                      key: name,
                      label: name
                    }))}
                  />
                )}
                <div className="spreadsheet-info">
                  {spreadsheetContent.currentSheet && spreadsheetContent.sheetNames && spreadsheetContent.sheetNames.length > 1 && (
                    <span style={{ marginRight: 16 }}>当前页签: {spreadsheetContent.currentSheet}</span>
                  )}
                  {spreadsheetContent.totalRows !== undefined && (
                    <span>共 {spreadsheetContent.totalRows} 行 × {spreadsheetContent.data.headers.length} 列</span>
                  )}
                  {spreadsheetContent.truncated && (
                    <span className="truncated-warning">（仅显示前 10000 行）</span>
                  )}
                </div>
                <div className="spreadsheet-search">
                  <Input
                    placeholder="搜索任意列..."
                    allowClear
                    value={spreadsheetSearchText}
                    onChange={(e) => setSpreadsheetSearchText(e.target.value)}
                    style={{ width: 250 }}
                    size="small"
                  />
                  {spreadsheetSearchText && (
                    <span className="spreadsheet-search-result">
                      找到 {filteredSpreadsheetData.length} 行
                    </span>
                  )}
                </div>
                <Table
                  dataSource={filteredSpreadsheetData.map((row, idx) => {
                    const rowData: Record<string, string> = { key: String(idx) }
                    row.forEach((cell, cellIdx) => {
                      rowData[String(cellIdx)] = cell
                    })
                    return rowData
                  })}
                  columns={spreadsheetContent.data.headers.map((header, idx) => ({
                    title: header || `列${idx + 1}`,
                    dataIndex: String(idx),
                    key: String(idx),
                    ellipsis: true,
                    width: 150
                  }))}
                  scroll={{ x: 'max-content', y: 'calc(100vh - 280px)' }}
                  size="small"
                  pagination={{ pageSize: 50, showSizeChanger: true, showTotal: (total) => `共 ${total} 行` }}
                  bordered
                />
              </>
            )}
          </div>
        </div>
      )}

      {currentPage === 'imageViewer' && imageContent && (
        <div className="viewer-page">
          <div className="viewer-header">
            <Button 
              type="text" 
              icon={<ArrowLeftOutlined />} 
              onClick={() => {
                setImageContent(null)
                navigateBack()
              }}
              style={{ marginRight: 8 }}
            >
              返回
            </Button>
            <div className="viewer-title"><FileImageOutlined /> {imageContent.name}</div>
          </div>
          <div className="viewer-content viewer-page-content image-page-content">
            {imageLoading ? (
              <div className="viewer-loading">加载中...</div>
            ) : (
              <div style={{ display: 'flex', width: '100%', height: '100%', gap: 16 }}>
                {/* 左侧：图片显示区域 */}
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f5f5', borderRadius: 4, position: 'relative', overflow: 'auto' }}>
                  <div className="image-container" style={{ position: 'relative', display: 'inline-block', padding: 8 }}>
                    {/* 虚线外边框 */}
                    <div style={{ 
                      position: 'absolute', 
                      top: 8, 
                      left: 8, 
                      right: 8, 
                      bottom: 8, 
                      border: '2px dashed #1890ff',
                      pointerEvents: 'none',
                      zIndex: 1
                    }}></div>
                    <img 
                      src={imageContent.dataUrl} 
                      alt={imageContent.name} 
                      style={{ 
                        maxWidth: '100%', 
                        maxHeight: 'calc(100vh - 180px)', 
                        objectFit: 'contain',
                        display: 'block',
                        position: 'relative',
                        zIndex: 0
                      }} 
                    />
                    {/* 长宽线框 */}
                    {imageContent.width && imageContent.height && (
                      <>
                        {/* 宽度线 - 图片底部 */}
                        <div style={{ 
                          position: 'absolute', 
                          bottom: -24, 
                          left: '50%', 
                          transform: 'translateX(-50%)',
                          borderTop: '1px solid #1890ff',
                          padding: '4px 12px',
                          background: '#fff',
                          fontSize: 12,
                          color: '#1890ff',
                          whiteSpace: 'nowrap'
                        }}>
                          {imageContent.width} px
                        </div>
                        {/* 高度线 - 图片右侧 */}
                        <div style={{ 
                          position: 'absolute', 
                          right: -24, 
                          top: '50%', 
                          transform: 'translateY(-50%)',
                          borderLeft: '1px solid #1890ff',
                          padding: '12px 4px',
                          background: '#fff',
                          fontSize: 12,
                          color: '#1890ff',
                          writingMode: 'vertical-rl'
                        }}>
                          {imageContent.height} px
                        </div>
                      </>
                    )}
                  </div>
                </div>
                {/* 右侧：图片信息 */}
                <div style={{ width: 200, background: '#fff', borderRadius: 4, padding: 16, border: '1px solid #e8e8e8' }}>
                  <div style={{ fontWeight: 'bold', marginBottom: 16, fontSize: 14 }}>图片信息</div>
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ color: '#888', fontSize: 12, marginBottom: 4 }}>文件名</div>
                    <div style={{ wordBreak: 'break-all' }}>{imageContent.name}</div>
                  </div>
                  {imageContent.width && imageContent.height && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ color: '#888', fontSize: 12, marginBottom: 4 }}>尺寸</div>
                      <div>{imageContent.width} × {imageContent.height} 像素</div>
                    </div>
                  )}
                  {imageContent.modifiedAt && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ color: '#888', fontSize: 12, marginBottom: 4 }}>修改时间</div>
                      <div>{new Date(imageContent.modifiedAt).toLocaleString('zh-CN')}</div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal
        title={<><ExclamationCircleOutlined style={{ color: '#faad14', marginRight: 8 }} />确认删除</>}
        open={deleteModalVisible}
        onOk={handleDeleteConfirm}
        onCancel={closeDeleteModal}
        okText="确定"
        cancelText="取消"
        confirmLoading={deleteLoading}
        okButtonProps={{ danger: true }}
      >
        <p>确定要删除 <strong>{deletingItem?.name}</strong> 吗？</p>
        <p style={{ color: '#ff4d4f' }}>
          {deletingItem?.type === 'folder' ? '文件夹及其所有内容将被永久删除，无法恢复！' : '此操作无法恢复！'}
        </p>
      </Modal>
    </div>
  )
}

export default App
