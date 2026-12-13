# Pastelet

一个以**本地隐私存储**为核心的剪贴板历史桌面效率工具。基于 Electron + React 19 + TypeScript + Vite 构建，提供高密度中文界面、8 类内容高保真还原与全键盘效率流，原生支持 **macOS** 与 **Windows**。

## 下载与安装

前往 [Releases 页面](https://github.com/jlhde123/pastelet/releases) 下载对应系统的安装包：

- **macOS（Apple Silicon M1–M5）**：
  - **方式一（推荐 · 终端一键免隔离安装）**：直接拉取最新 Release 装入「应用程序」，不会附加浏览器下载隔离属性，装完直接可打开：
    ```bash
    curl -fsSL https://github.com/jlhde123/pastelet/releases/latest/download/Pastelet-1.5.3-macOS-arm64.zip -o /tmp/Pastelet.zip && unzip -qo /tmp/Pastelet.zip -d /Applications && xattr -cr /Applications/Pastelet.app && rm /tmp/Pastelet.zip && open /Applications/Pastelet.app
    ```
  - **方式二（手动下载 DMG）**：下载 `Pastelet-1.5.3-macOS-arm64.dmg`，挂载后将 `Pastelet.app` 拖入「应用程序」。由于开源构建未使用付费 Apple 开发者证书公证（Notarize），若通过浏览器下载后首次打开被 macOS Gatekeeper 拦截提示“已损坏”或“无法验证开发者”，在终端执行一次以下命令清除浏览器隔离标记即可永久正常打开：
    ```bash
    xattr -cr /Applications/Pastelet.app
    ```
  - 启动后以**纯菜单栏工具**形态驻留右上角状态栏（不占用 Dock 栏），可在任意桌面空间（Space）及全屏应用上方直接唤起；首次使用自动粘贴时，按提示在「系统设置 → 隐私与安全性 → 辅助功能」中勾选允许 Pastelet 即可。
- **Windows（x64）**：可运行免安装单文件便携包 `Pastelet-1.5.3-Windows.exe`，或安装版 `Pastelet-Setup-1.5.3.exe`。

---

## 核心特性

- **自动识别 8 类剪贴板内容**：
  - 普通文本、图片（自动显示像素宽高与透明格/浅底/深底切换）、JSON（支持格式化与单行压缩切换）、HTTP(S) 链接、代码片段、HTML/RTF 富文本（支持可读摘要与原始标记切换）、文件引用（兼容 macOS Finder 与 Windows 资源管理器单/多文件复制，自动解析文件名、扩展名与目录路径）、十六进制颜色（自动换算 `HEX / RGB / HSL` 并支持分格式复制）。
- **原格式保真与智能去重**：
  - 保留标准 MIME 与系统原生文件剪贴板数据，图片、富文本和文件引用可按原格式再次复制与自动粘贴；HTML 仅作安全文本展示，不执行脚本或加载外部资源。
  - 跨应用复制相同文本、像素一致的图片或相同文件时自动规范化去重；从历史列表选中粘贴后自动刷新时间戳并置顶。
- **双视图与时间线**：支持卡片网格与高密度紧凑列表两种视图（自动按“今天 / 昨天 / 更早”分组展示相对时间），视图模式、排序方式与侧栏折叠状态均自动持久化。
- **本地安全存储**：支持收藏、自定义重命名、标签归档及已有标签一键复用、删除撤销、清空未收藏历史与 JSON 备份导出；采用临时文件原子写入，完全离线运行、不联网上传。

---

## 快捷键与效率流

- **全局唤起**：默认 macOS 为 **`⌘ + Shift + V`**，Windows 为 **`Ctrl + Shift + V`**（支持在偏好设置中自定义录制）。
- **确定性鼠标操作**：**单击**卡片在右侧详情栏查看/编辑完整内容；**双击**卡片（或点击快捷粘贴/复制按钮）立即执行粘贴或复制。
- **全键盘操作**：
  - 唤起后自动聚焦搜索框，实时过滤并高亮命中片段；按 `Enter` 直接使用首条记录，`Shift + Enter` 强制以**纯文本**粘贴/复制。
  - 按 **`⌥ + 1` ～ `⌥ + 9`**（Windows 为 **`Alt + 1` ～ `Alt + 9`**）一键粘贴/复制当前列表前 9 条记录。
  - 按 `↓` 进入卡片区，方向键支持网格与列表移动；按 `Space` 打开右侧详情后，继续按方向键可**实时联动翻阅**相邻记录详情。
  - 卡片焦点上按 `⌘/Ctrl + C` 复制原格式，`⌘/Ctrl + Shift + C` 复制纯文本，`⌘/Ctrl + D` 收藏/取消收藏，`Backspace` / `Delete` 删除记录，`⌘/Ctrl + Z` 恢复最近删除项。
  - 按 `Ctrl + Tab` / `Ctrl + Shift + Tab` 切换内容分类；按 `⌘/Ctrl + K` 聚焦搜索框，`⌘/Ctrl + B` 折叠/展开侧边栏，`⌘/Ctrl + ,` 打开偏好设置。
  - 按 `Esc` 依次执行：退出输入框焦点 → 关闭详情面板 → 清空搜索词 → 收起窗口并返回原输入窗口。

---

## 数据范围与隐私说明

历史数据保存在系统本地应用数据目录下的 `history.json`（macOS 位于 `~/Library/Application Support/Pastelet/`，Windows 位于 `%APPDATA%/Pastelet/`）。历史与导出文件未加密且不联网上传，复制密码等敏感信息前可点击顶栏状态胶囊或菜单栏图标暂停记录。

默认保留 30 天、300 条；单条内容上限 10 MB，普通历史总原始内容上限 64 MB。超出限制时优先清理最旧的未收藏记录。**已收藏的内容永久保存**，不受保留时长、条数上限与 64 MB 历史容量限制，并同步独立备份至同目录的 `favorites.json`（历史文件丢失时自动恢复）。文件记录仅保存路径引用，原文件移动或删除后无法恢复。

---

## 本地开发与构建

环境要求：Node.js 22+ 与 pnpm。

```bash
git clone https://github.com/jlhde123/pastelet.git
cd pastelet
pnpm install

pnpm start        # 构建并启动桌面版
pnpm dev          # 浏览器界面预览模式
pnpm test         # 运行单元测试
pnpm build        # TypeScript 类型检查与 Vite 生产构建
pnpm run verify   # 依次执行单元测试与生产构建
pnpm pack         # 按当前平台打包未压缩目录版（macOS .app / Windows win-unpacked）
pnpm dist         # 按当前平台构建发布安装包（macOS dmg+zip / Windows portable exe）
```

原生桌面集成检查（测试数据隔离于临时目录或 `.test-data`）：

```bash
pnpm build
pnpm exec electron tests/keyboard-check.cjs   # 全键盘导航、联动预览、删卡恢复与快捷键集成验证
pnpm exec electron tests/tray-check.cjs       # 菜单栏/托盘驻留、后台采集与渲染崩溃恢复验证
pnpm exec electron . --smoke-test             # 原生剪贴板读写、文件引用往返、主题切换与响应式布局冒烟测试
```

## 开源许可

[MIT License](LICENSE)
