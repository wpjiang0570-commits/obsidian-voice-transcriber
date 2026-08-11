import { App, Notice, Plugin, TFile, requestUrl } from 'obsidian';

// 模型下载地址（首次使用时自动下载，从 GitHub Release 获取更稳定）
const MODEL_URL = 'https://github.com/wpjiang0570-commits/obsidian-voice-transcriber/releases/download/v2.0.0/ggml-tiny-q5_1.bin';
const WHISPER_JS_URL = 'https://github.com/wpjiang0570-commits/obsidian-voice-transcriber/releases/download/v2.0.0/whisper-main.js';

export default class VoiceTranscriberPlugin extends Plugin {
    private modelPath = '';
    private whisperReady = false;

    async onload() {
        // 插件数据目录（存放 whisper 文件和模型）
        this.modelPath = `${this.manifest.dir}/whisper`;

        this.addRibbonIcon('audio-file', '选择音频文件转文字', () => {
            this.selectAndTranscribe();
        });

        this.addCommand({
            id: 'transcribe-audio',
            name: '选择音频文件并转文字',
            callback: () => this.selectAndTranscribe(),
        });

        // 启动时检查并下载模型
        new Notice('🔄 正在准备本地语音引擎…');
        await this.prepareWhisper();
    }

    async prepareWhisper() {
        try {
            // 检查 whisper-main.js 是否存在
            const whisperJsPath = `${this.modelPath}/whisper-main.js`;
            const modelPath = `${this.modelPath}/ggml-tiny-q5_1.bin`;

            // 创建 whisper 目录
            const folder = this.app.vault.getAbstractFileByPath(this.modelPath);
            if (!folder) {
                await this.app.vault.createFolder(this.modelPath);
            }

            // 检查模型是否存在
            const modelFile = this.app.vault.getAbstractFileByPath(modelPath);
            if (!modelFile) {
                new Notice('📥 正在下载语音模型(31MB)，请勿关闭…');
                await this.downloadFile(MODEL_URL, modelPath);
                new Notice('✅ 模型下载完成');
            }

            // 检查 whisper.js 是否存在
            const jsFile = this.app.vault.getAbstractFileByPath(whisperJsPath);
            if (!jsFile) {
                await this.downloadFile(WHISPER_JS_URL, whisperJsPath);
            }

            this.whisperReady = true;
            new Notice('✅ 本地语音引擎就绪');
        } catch (err) {
            console.error('Whisper preparation failed:', err);
            new Notice('❌ 模型准备失败: ' + (err as Error).message);
        }
    }

    async downloadFile(url: string, destPath: string) {
        const resp = await requestUrl({ url });
        if (resp.status !== 200) {
            throw new Error(`下载失败: HTTP ${resp.status}`);
        }
        // 将 ArrayBuffer 写入 vault
        const binary = resp.arrayBuffer;
        await this.app.vault.createBinary(destPath, binary);
    }

    async selectAndTranscribe() {
        if (!this.whisperReady) {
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
                console.error('Transcribe failed:', err);
                new Notice('❌ 转写失败: ' + (err as Error).message);
            }
        };
        input.click();
    }

    async transcribeFile(file: File): Promise<string> {
        // 读取文件为 ArrayBuffer
        const buffer = await file.arrayBuffer();

        // 使用 AudioContext 解码音频为 PCM
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const audioBuffer = await audioCtx.decodeAudioData(buffer);

        // 混音为单声道，重采样到 16kHz
        const pcmData = this.convertToMono16k(audioBuffer);

        // 通过 whisper.wasm 进行转写
        const text = await this.runWhisper(pcmData);
        return text;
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
        // 使用 whisper.wasm 进行转写
        // 这里需要加载 whisper-main.js 并通过其 Module API 调用
        
        return new Promise((resolve, reject) => {
            try {
                // 检查 whisper 模块是否已加载
                const mod = (window as any).WhisperModule;
                if (!mod) {
                    reject(new Error('Whisper 引擎未加载'));
                    return;
                }

                // 调用 whisper API
                // 这里的实际 API 取决于 whisper.cpp WASM 编译的导出
                // 标准用法：
                // 1. whisper_init_from_file(modelPath)
                // 2. whisper_full(ctx, params, pcmData, pcmLength)
                // 3. whisper_full_get_segment_text(ctx, i)
                
                const ctx = mod.whisper_init_from_file(
                    this.app.vault.adapter.getResourcePath(`${this.modelPath}/ggml-tiny-q5_1.bin`)
                );
                
                if (!ctx) {
                    reject(new Error('模型加载失败'));
                    return;
                }

                // 设置参数
                const params = mod.whisper_full_default_params(0); // WHISPER_SAMPLING_GREEDY
                params.language = 'zh';
                params.translate = false;
                params.print_realtime = false;
                params.print_progress = false;

                // 运行转写
                const result = mod.whisper_full(ctx, params, pcmData, pcmData.length);
                if (result !== 0) {
                    mod.whisper_free(ctx);
                    reject(new Error('转写失败'));
                    return;
                }

                // 获取结果
                const nSegments = mod.whisper_full_n_segments(ctx);
                let text = '';
                for (let i = 0; i < nSegments; i++) {
                    text += mod.whisper_full_get_segment_text(ctx, i);
                }

                mod.whisper_free(ctx);
                resolve(text.trim());
            } catch (err) {
                reject(err);
            }
        });
    }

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
