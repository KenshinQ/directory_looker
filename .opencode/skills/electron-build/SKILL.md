---
name: electron-build
description: Electron 项目编译工具，用于生成可运行的 exe（不打包成安装文件）。适用于当前项目的快速编译和更新。
author: kenshin
---

# Electron Build Skill

用于编译 Electron + Vite + React + TypeScript 项目，生成可运行的 exe 文件。

## 项目信息

- 技术栈: Electron 28 + Vite 5 + React 18 + TypeScript 5 + Ant Design 5
- 入口: `electron/main.ts` (主进程), `src/App.tsx` (渲染进程)
- 输出: `release/win-unpacked/Directory Looker.exe`

## 编译命令

### 方式一：使用 npm 脚本（推荐）

```powershell
# 完整构建（生成 exe）
npm run build:exe
```

这会依次执行：
1. `tsc` - 编译 TypeScript
2. `vite build` - 构建前端资源
3. `electron-builder --win --x64` - 打包为可运行 exe

### 方式二：分步执行

```powershell
# Step 1: 编译 TypeScript + Vite
npm run build:vite

# Step 2: 打包为 exe
npx electron-builder --win --x64
```

### 方式三：快速测试（不打包）

如果只是修改了代码想要快速测试：

```powershell
npm run build:vite
npx electron .
```

## 输出产物

- `release/win-unpacked/Directory Looker.exe` - 可直接运行的可执行文件
- `release/win-unpacked/resources/` - 应用资源
- `release/win-unpacked/locales/` - 多语言文件

## 注意事项

1. 无需管理员权限
2. 确保 Node.js 版本 >= 18
3. 首次运行需要 `npm install` 安装依赖
4. 编译产物位于 `release/win-unpacked/` 目录