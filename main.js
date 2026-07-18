"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => VoiceTranscriberPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var MODEL_URL = "https://github.com/wpjiang0570-commits/obsidian-voice-transcriber/releases/download/v2.0.0/ggml-tiny-q5_1.bin";
var WHISPER_JS_URL = "https://github.com/wpjiang0570-commits/obsidian-voice-transcriber/releases/download/v2.0.0/whisper-main.js";
var VoiceTranscriberPlugin = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.modelPath = "";
    this.whisperReady = false;
  }
  async onload() {
    this.modelPath = `${this.manifest.dir}/whisper`;
    this.addRibbonIcon("audio-file", "\u9009\u62E9\u97F3\u9891\u6587\u4EF6\u8F6C\u6587\u5B57", () => {
      this.selectAndTranscribe();
    });
    this.addCommand({
      id: "transcribe-audio",
      name: "\u9009\u62E9\u97F3\u9891\u6587\u4EF6\u5E76\u8F6C\u6587\u5B57",
      callback: () => this.selectAndTranscribe()
    });
    new import_obsidian.Notice("\u{1F504} \u6B63\u5728\u51C6\u5907\u672C\u5730\u8BED\u97F3\u5F15\u64CE\u2026");
    await this.prepareWhisper();
  }
  async prepareWhisper() {
    try {
      const whisperJsPath = `${this.modelPath}/whisper-main.js`;
      const modelPath = `${this.modelPath}/ggml-tiny-q5_1.bin`;
      const folder = this.app.vault.getAbstractFileByPath(this.modelPath);
      if (!folder) {
        await this.app.vault.createFolder(this.modelPath);
      }
      const modelFile = this.app.vault.getAbstractFileByPath(modelPath);
      if (!modelFile) {
        new import_obsidian.Notice("\u{1F4E5} \u6B63\u5728\u4E0B\u8F7D\u8BED\u97F3\u6A21\u578B(31MB)\uFF0C\u8BF7\u52FF\u5173\u95ED\u2026");
        await this.downloadFile(MODEL_URL, modelPath);
        new import_obsidian.Notice("\u2705 \u6A21\u578B\u4E0B\u8F7D\u5B8C\u6210");
      }
      const jsFile = this.app.vault.getAbstractFileByPath(whisperJsPath);
      if (!jsFile) {
        await this.downloadFile(WHISPER_JS_URL, whisperJsPath);
      }
      this.whisperReady = true;
      new import_obsidian.Notice("\u2705 \u672C\u5730\u8BED\u97F3\u5F15\u64CE\u5C31\u7EEA");
    } catch (err) {
      console.error("Whisper preparation failed:", err);
      new import_obsidian.Notice("\u274C \u6A21\u578B\u51C6\u5907\u5931\u8D25: " + err.message);
    }
  }
  async downloadFile(url, destPath) {
    const resp = await (0, import_obsidian.requestUrl)({ url });
    if (resp.status !== 200) {
      throw new Error(`\u4E0B\u8F7D\u5931\u8D25: HTTP ${resp.status}`);
    }
    const binary = resp.arrayBuffer;
    await this.app.vault.createBinary(destPath, binary);
  }
  async selectAndTranscribe() {
    if (!this.whisperReady) {
      new import_obsidian.Notice("\u26A0\uFE0F \u8BED\u97F3\u5F15\u64CE\u5C1A\u672A\u5C31\u7EEA\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*,.wav,.mp3,.m4a,.webm,.mp4,.aac,.flac,.ogg";
    input.onchange = async (event) => {
      var _a;
      const file = (_a = event.target.files) == null ? void 0 : _a[0];
      if (!file)
        return;
      new import_obsidian.Notice("\u{1F504} \u6B63\u5728\u8F6C\u5199\uFF0C\u8BF7\u7A0D\u5019\u2026");
      try {
        const text = await this.transcribeFile(file);
        await this.appendToDailyNote(text, file.name);
        new import_obsidian.Notice("\u2705 \u8F6C\u5199\u5B8C\u6210\uFF01");
      } catch (err) {
        console.error("Transcribe failed:", err);
        new import_obsidian.Notice("\u274C \u8F6C\u5199\u5931\u8D25: " + err.message);
      }
    };
    input.click();
  }
  async transcribeFile(file) {
    const buffer = await file.arrayBuffer();
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const audioBuffer = await audioCtx.decodeAudioData(buffer);
    const pcmData = this.convertToMono16k(audioBuffer);
    const text = await this.runWhisper(pcmData);
    return text;
  }
  convertToMono16k(audioBuffer) {
    const numChannels = audioBuffer.numberOfChannels;
    const sampleRate = audioBuffer.sampleRate;
    const length = audioBuffer.length;
    let mono;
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
    const targetRate = 16e3;
    if (sampleRate === targetRate)
      return mono;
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
  async runWhisper(pcmData) {
    return new Promise((resolve, reject) => {
      try {
        const mod = window.WhisperModule;
        if (!mod) {
          reject(new Error("Whisper \u5F15\u64CE\u672A\u52A0\u8F7D"));
          return;
        }
        const ctx = mod.whisper_init_from_file(
          this.app.vault.adapter.getResourcePath(`${this.modelPath}/ggml-tiny-q5_1.bin`)
        );
        if (!ctx) {
          reject(new Error("\u6A21\u578B\u52A0\u8F7D\u5931\u8D25"));
          return;
        }
        const params = mod.whisper_full_default_params(0);
        params.language = "zh";
        params.translate = false;
        params.print_realtime = false;
        params.print_progress = false;
        const result = mod.whisper_full(ctx, params, pcmData, pcmData.length);
        if (result !== 0) {
          mod.whisper_free(ctx);
          reject(new Error("\u8F6C\u5199\u5931\u8D25"));
          return;
        }
        const nSegments = mod.whisper_full_n_segments(ctx);
        let text = "";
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
  async appendToDailyNote(text, fileName) {
    const folderPath = "\u8BED\u97F3\u8F6C\u5199";
    const folder = this.app.vault.getAbstractFileByPath(folderPath);
    if (!folder) {
      await this.app.vault.createFolder(folderPath);
    }
    const now = /* @__PURE__ */ new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const noteName = `${folderPath}/${dateStr}.md`;
    const baseName = fileName.replace(/\.[^/.]+$/, "");
    const newSection = ["", `## ${timeStr} \u2014 ${baseName}`, "", text, ""].join("\n");
    const existingFile = this.app.vault.getAbstractFileByPath(noteName);
    if (existingFile instanceof import_obsidian.TFile) {
      const existingContent = await this.app.vault.read(existingFile);
      const trimmed = existingContent.replace(/\s+$/, "");
      await this.app.vault.modify(existingFile, trimmed + newSection);
      const leaf = this.app.workspace.getLeaf(false);
      await leaf.openFile(existingFile);
    } else {
      const content = ["---", `title: "${dateStr} \u8BED\u97F3\u8F6C\u5199"`, `date: ${dateStr}`, "---", "", newSection.trim(), ""].join("\n");
      const noteFile = await this.app.vault.create(noteName, content);
      const leaf = this.app.workspace.getLeaf(false);
      await leaf.openFile(noteFile);
    }
  }
};
