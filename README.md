# 托盘倒计时（Tray Countdown）

一款常驻 Windows 系统托盘的轻量倒计时工具。平时隐藏于托盘不打扰工作流，到点后通过循环提示音、系统通知和托盘图标闪烁提醒。

## 功能特性

- **托盘常驻**：启动后不占用任务栏，左键单击托盘图标或右键菜单「打开」显示/隐藏小窗；点击窗口外自动隐藏，计时不受影响。
- **灵活计时**：支持 1 / 3 / 5 / 10 / 15 / 25 / 45 分钟预设，以及时/分/秒自定义输入（最大 99:59:59）。
- **完整控制**：支持开始、暂停、继续、重置，实时显示剩余时间与进度。
- **多重提醒**：倒计时结束后循环播放内置提示音、发送 Windows 系统通知并闪烁托盘图标；点击「知道了」停止提醒并保留上次时长。
- **实用细节**：记住上次设置的时长、支持开机自启开关、单实例运行、托盘 Tooltip 显示剩余时间、基于绝对时间戳保证休眠唤醒后计时准确。

## 快捷键与操作

| 操作 | 说明 |
|---|---|
| 左键单击托盘图标 | 显示 / 隐藏小窗 |
| 右键单击托盘图标 | 打开菜单（打开 / 开机自启 / 退出） |
| `Enter` | 触发当前主按钮（开始 / 暂停 / 继续 / 知道了） |
| `Esc` | 隐藏小窗（不退出程序） |

> 右键菜单中的「退出」是彻底结束程序的方式，直接关闭小窗仅会隐藏窗口。

## 下载与安装

前往 GitHub Releases 页面下载最新版本：[**Releases · tutu-cmyk/time_table_plan**](https://github.com/tutu-cmyk/time_table_plan/releases)

当前版本 [v1.0.0](https://github.com/tutu-cmyk/time_table_plan/releases/tag/v1.0.0) 提供两种安装方式：

- [TrayCountdown-Setup-1.0.0.exe](https://github.com/tutu-cmyk/time_table_plan/releases/download/v1.0.0/TrayCountdown-Setup-1.0.0.exe)：NSIS 安装包（原 `托盘倒计时 Setup 1.0.0.exe`），可自定义安装目录并创建桌面快捷方式。
- [TrayCountdown-Portable-1.0.0.exe](https://github.com/tutu-cmyk/time_table_plan/releases/download/v1.0.0/TrayCountdown-Portable-1.0.0.exe)：免安装便携版（原 `托盘倒计时 1.0.0.exe`），双击直接运行。

适用于 Windows 10（1809+）/ Windows 11 x64。

## 本地开发

环境要求：Node.js >= 22，Windows 10/11。

```bash
# 安装依赖
npm install

# 启动应用
npm start

# 运行单元测试
npm test

# 重新生成图标与提示音资源（可选）
npm run assets

# 打包 Windows 安装包与便携版（输出到 dist/）
npm run build:win
```

## 项目结构

```text
├── assets/               # 托盘图标、应用图标与提示音资源
├── scripts/              # 资源生成脚本
├── src/
│   ├── main.js           # Electron 主进程：托盘、窗口、通知、计时调度与 IPC
│   ├── preload.js        # contextBridge 预加载脚本
│   ├── timer.js          # 基于时间戳的倒计时核心逻辑
│   ├── store.js          # 本地配置持久化
│   ├── shared/           # 主/渲染进程共享工具（时间格式化等）
│   └── renderer/         # 小窗界面（原生 HTML / CSS / JS）
├── test/                 # Node 内置测试框架单元测试
└── PRD.md                # 产品需求文档
```

## 技术说明

- 基于 Electron 45，界面使用原生 HTML/CSS/JS，无前端框架依赖，不联网、不收集数据。
- 计时由主进程基于绝对结束时间戳计算，不受渲染进程后台节流影响；小窗隐藏时提醒音仍能正常播放。
- 渲染进程不直接访问 Node API，全部通过预加载脚本暴露的 IPC 接口通信。
