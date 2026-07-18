# 🎤 语音转文字

> 在 Obsidian 中选择录音文件，自动使用你手机或电脑本地的 Whisper 模型转写为文字。**全程离线、免费、无需密钥。**

## 功能

- 🎤 **选择音频文件 → 本地转写成文字**
- 🤫 **全程离线**，音频不出设备
- 💰 **完全免费**，没有服务器费用
- 📝 **自动追加到每日笔记**，同一天录音自动汇总

## 工作原理

本插件将 [whisper.cpp](https://github.com/ggerganov/whisper.cpp) 编译为 WebAssembly（WASM），在 Obsidian 内直接运行：

```
你选择音频文件 → 插件解码音频 → whisper.wasm 本地推理 → 文字存入每日笔记
                                   ↕
                         在你的手机/电脑 CPU 上运行
                         音频不出设备，不经过任何服务器
```

## 安装

通过 Obsidian BRAT 插件安装：

1. 安装 [BRAT](obsidian://show-plugin?id=obsidian42-brat) 插件
2. 在 BRAT 设置中添加仓库地址：
   ```
   https://github.com/wpjiang0570-commits/obsidian-voice-transcriber
   ```
3. 选择版本 `2.0.0`，点击安装
4. **首次使用会自动下载模型（31MB）**，耐心等待完成

## 使用

1. 点击功能区 🎤 图标
2. 选择音频文件（支持 .wav/.mp3/.m4a 等格式）
3. 等待转写完成（5分钟音频约需要 30秒-3分钟）
4. 转写结果自动追加到「语音转写」文件夹下的今日笔记

> ⚠️ 首次使用需要下载 whisper 模型文件（31MB），请确保手机联网
> ⚠️ 转写速度取决于手机 CPU 性能，手机越快转写越快

## 技术架构

- **插件**: TypeScript + esbuild
- **语音引擎**: whisper.cpp → WebAssembly
- **模型**: Whisper tiny (Q5_1 量化, 31MB)

## 开发

```bash
npm install
npx esbuild main.ts --bundle --external:obsidian --external:electron \
  --format=cjs --target=es2018 --outfile=main.js
```

## 许可

MIT
