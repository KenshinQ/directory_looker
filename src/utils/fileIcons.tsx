import React from 'react'
import {
  FolderOutlined,
  FileTextOutlined,
  PictureOutlined,
  VideoCameraOutlined,
  SoundOutlined,
  FileZipOutlined,
  SettingOutlined,
  FileOutlined,
  CodeOutlined
} from '@ant-design/icons'
import { FileType } from '../types'

interface FileIconProps {
  type: FileType
  size?: number
}

export const getFileIcon = (type: FileType): React.ReactNode => {
  const iconMap: Record<FileType, React.ReactNode> = {
    code: <CodeOutlined />,
    document: <FileTextOutlined />,
    image: <PictureOutlined />,
    video: <VideoCameraOutlined />,
    audio: <SoundOutlined />,
    archive: <FileZipOutlined />,
    config: <SettingOutlined />,
    folder: <FolderOutlined />,
    other: <FileOutlined />
  }

  return iconMap[type] || <FileOutlined />
}

export const FileIcon: React.FC<FileIconProps> = ({ type, size = 16 }) => {
  return (
    <span style={{ fontSize: size, color: getFileColor(type) }}>
      {getFileIcon(type)}
    </span>
  )
}

export const getFileColor = (type: FileType): string => {
  const colorMap: Record<FileType, string> = {
    code: '#61afef',
    document: '#98c379',
    image: '#c678dd',
    video: '#e06c75',
    audio: '#d19a66',
    archive: '#56b6c2',
    config: '#e5c07b',
    folder: '#ffc107',
    other: '#abb2bf'
  }

  return colorMap[type] || '#abb2bf'
}

export const getFileTypeName = (type: FileType): string => {
  const nameMap: Record<FileType, string> = {
    code: 'Code',
    document: 'Document',
    image: 'Image',
    video: 'Video',
    audio: 'Audio',
    archive: 'Archive',
    config: 'Config',
    folder: 'Folder',
    other: 'Other'
  }

  return nameMap[type] || 'Other'
}