import { App, Notice, Plugin, TFile, requestUrl } from 'obsidian';

// 模型和引擎下载地址（首次使用时自动下载）
const MODEL_URL = 'https://github.com/wpjiang0570-commits/obsidian-voice-transcriber/releases/download/v2.0.0/ggml-tiny-q5_1.bin';
const WHISPER_JS_URL = 'https://github.com/wpjiang0570-commits/obsidian-voice-transcriber/releases/download/v2.0.0/whisper-main.js';

export default class VoiceTranscriberPlugin extends Plugin {
    private whisperDir = '';
    private engineReady = false;
    private fsModelLoaded = false;
    private instance: any = null;

    async onload() {
        this.whisperDir = `${this.manifest.dir}/whisper`;

        this.addRibbonIcon('audio-file', '选择音频文件转文字', () => {
            this.selectAndTranscribe();
        });

        this.addCommand({
            id: 'transcribe-audio',
            name: '选择音频文件并转文字',
            callback: () => this.selectAndTranscribe(),
        });

        // 启动时准备引擎（不阻塞界面）
        new Notice('🔄 正在准备语音引擎…');
        this.prepareWhisper().catch((err) => {
            console.error('Whisper 准备失败:', err);
            new Notice('❌ 语音引擎准备失败: ' + (err as Error).message);
        });
    }

    // ===== 引擎与模型准备 =====

    async prepareWhisper() {
        // 创建 whisper 数据目录
        if (!this.app.vault.getAbstractFileByPath(this.whisperDir)) {
            await this.app.vault.createFolder(this.whisperDir);
        }

        // 下载模型（31MB）
        const modelPath = `${this.whisperDir}/ggml-tiny-q5_1.bin`;
        if (!this.app.vault.getAbstractFileByPath(modelPath)) {
            new Notice('📥 正在下载语音模型(31MB)，请勿关闭…');
            await this.downloadFile(MODEL_URL, modelPath);
            new Notice('✅ 模型下载完成');
        }

        // 下载 whisper 引擎
        const jsPath = `${this.whisperDir}/whisper-main.js`;
        if (!this.app.vault.getAbstractFileByPath(jsPath)) {
            await this.downloadFile(WHISPER_JS_URL, jsPath);
        }

        // 加载引擎
        await this.loadWhisperEngine(jsPath);
        this.engineReady = true;
        new Notice('✅ 语音引擎就绪');
    }

    async downloadFile(url: string, destPath: string) {
        const resp = await requestUrl({ url });
        if (resp.status !== 200) {
            throw new Error(`下载失败: HTTP ${resp.status}`);
        }
        await this.app.vault.createBinary(destPath, resp.arrayBuffer);
    }

    // 加载并执行 whisper-main.js（emscripten 单文件 WASM 模块）
    async loadWhisperEngine(jsPath: string) {
        const g = window as any;

        // 读取 JS 源码（用二进制读，避免编码问题）
        const bin = await this.app.vault.adapter.readBinary(jsPath);
        const code = new TextDecoder('utf-8').decode(bin);

        // 预置全局 Module 对象（emscripten 约定）
        if (!g.Module || typeof g.Module !== 'object') {
            g.Module = {};
        }
        g.Module.print = (t: string) => console.log('[whisper]', t);
        g.Module.printErr = (t: string) => console.error('[whisper]', t);

        // 等待 embind 导出就绪（init / full_default 可用）
        const ready = new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('引擎加载超时')), 90000);
            const check = () => {
                if (typeof g.Module.init === 'function' && typeof g.Module.full_default === 'function') {
                    clearTimeout(timer);
                    resolve();
                } else {
                    setTimeout(check, 300);
                }
            };
            const orig = g.Module.onRuntimeInitialized;
            g.Module.onRuntimeInitialized = () => {
                if (typeof orig === 'function') orig();
                check();
            };
            setTimeout(check, 300);
        });

        // 执行引擎代码
        const fn = new Function(code);
        fn.call(g);

        await ready;
    }

    // ===== 转写 =====

    async selectAndTranscribe() {
        if (!this.engineReady) {
            new Notice('⚠️ 语音引擎尚未就绪，请稍后重试');
            return;
        }

        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'audio/*,.wav,.mp3,.m4a,.webm,.mp4,.aac,.flac,.ogg';

        input.onchange = async (event) => {
            const file = (event.target as HTMLInputElement).files?.[0];
            if (!file) return;

            new Notice('🔄 正在转写，请稍候…');
            try {
                const text = await this.transcribeFile(file);
                await this.appendToDailyNote(text, file.name);
                new Notice('✅ 转写完成！');
            } catch (err) {
                console.error('转写失败:', err);
                new Notice('❌ 转写失败: ' + (err as Error).message);
            }
        };
        input.click();
    }

    async transcribeFile(file: File): Promise<string> {
        // 读取文件并解码为 16kHz 单声道 PCM
        const buffer = await file.arrayBuffer();
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const audioBuffer = await audioCtx.decodeAudioData(buffer);
        const pcmData = this.convertToMono16k(audioBuffer);

        return await this.runWhisper(pcmData);
    }

    convertToMono16k(audioBuffer: AudioBuffer): Float32Array {
        const numChannels = audioBuffer.numberOfChannels;
        const sampleRate = audioBuffer.sampleRate;
        const length = audioBuffer.length;

        // 混音为单声道
        let mono: Float32Array;
        if (numChannels === 1) {
            mono = audioBuffer.getChannelData(0);
        } else {
            mono = new Float32Array(length);
            for (let i = 0; i < numChannels; i++) {
                const channel = audioBuffer.getChannelData(i);
                for (let s = 0; s < length; s++) {
                    mono[s] += channel[s] / numChannels;
                }
            }
        }

        // 重采样到 16kHz
        const targetRate = 16000;
        if (sampleRate === targetRate) return mono;

        const ratio = targetRate / sampleRate;
        const newLength = Math.round(length * ratio);
        const result = new Float32Array(newLength);
        for (let i = 0; i < newLength; i++) {
            const srcIdx = i / ratio;
            const idxFloor = Math.floor(srcIdx);
            const frac = srcIdx - idxFloor;
            if (idxFloor + 1 < length) {
                result[i] = mono[idxFloor] * (1 - frac) + mono[idxFloor + 1] * frac;
            } else {
                result[i] = mono[idxFloor];
            }
        }
        return result;
    }

    async runWhisper(pcmData: Float32Array): Promise<string> {
        const g = window as any;
        if (typeof g.Module?.init !== 'function' || typeof g.Module?.full_default !== 'function') {
            throw new Error('语音引擎未加载');
        }

        // 首次：把模型写入 WASM 虚拟文件系统
        if (!this.fsModelLoaded) {
            const modelPath = `${this.whisperDir}/ggml-tiny-q5_1.bin`;
            const modelBin = await this.app.vault.adapter.readBinary(modelPath);
            try { g.Module.FS_unlink('whisper.bin'); } catch (_) {}
            g.Module.FS_createDataFile('/', 'whisper.bin', new Uint8Array(modelBin), true, true);
            this.fsModelLoaded = true;
        }

        // 首次：初始化 whisper 实例
        if (!this.instance) {
            this.instance = g.Module.init('whisper.bin');
            if (!this.instance) {
                throw new Error('模型加载失败');
            }
        }

        // 转写（语言中文，4线程，不翻译）
        const text = g.Module.full_default(this.instance, pcmData, 'zh', 4, false);
        if (!text) {
            throw new Error('未识别到有效文字');
        }
        return String(text).trim();
    }

    // ===== 保存笔记 =====

    async appendToDailyNote(text: string, fileName: string) {
        const folderPath = '语音转写';
        const folder = this.app.vault.getAbstractFileByPath(folderPath);
        if (!folder) {
            await this.app.vault.createFolder(folderPath);
        }

        const now = new Date();
        const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        const noteName = `${folderPath}/${dateStr}.md`;
        const baseName = fileName.replace(/\.[^/.]+$/, '');
        const newSection = ['', `## ${timeStr} — ${baseName}`, '', text, ''].join('\n');

        const existingFile = this.app.vault.getAbstractFileByPath(noteName);
        if (existingFile instanceof TFile) {
            const existingContent = await this.app.vault.read(existingFile);
            const trimmed = existingContent.replace(/\s+$/, '');
            await this.app.vault.modify(existingFile, trimmed + newSection);
            const leaf = this.app.workspace.getLeaf(false);
            await leaf.openFile(existingFile);
        } else {
            const content = ['---', `title: "${dateStr} 语音转写"`, `date: ${dateStr}`, '---', '', newSection.trim(), ''].join('\n');
            const noteFile = await this.app.vault.create(noteName, content);
            const leaf = this.app.workspace.getLeaf(false);
            await leaf.openFile(noteFile);
        }
    }
}
