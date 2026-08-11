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
    this.whisperDir = "";
    this.engineReady = false;
    this.fsModelLoaded = false;
    this.instance = null;
  }
  async onload() {
    this.whisperDir = `${this.manifest.dir}/whisper`;
    this.addRibbonIcon("audio-file", "\u9009\u62E9\u97F3\u9891\u6587\u4EF6\u8F6C\u6587\u5B57", () => {
      this.selectAndTranscribe();
    });
    this.addCommand({
      id: "transcribe-audio",
      name: "\u9009\u62E9\u97F3\u9891\u6587\u4EF6\u5E76\u8F6C\u6587\u5B57",
      callback: () => this.selectAndTranscribe()
    });
    new import_obsidian.Notice("\u{1F504} \u6B63\u5728\u51C6\u5907\u8BED\u97F3\u5F15\u64CE\u2026");
    this.prepareWhisper().catch((err) => {
      console.error("Whisper \u51C6\u5907\u5931\u8D25:", err);
      new import_obsidian.Notice("\u274C \u8BED\u97F3\u5F15\u64CE\u51C6\u5907\u5931\u8D25: " + err.message);
    });
  }
  // ===== 引擎与模型准备 =====
  async prepareWhisper() {
    if (!this.app.vault.getAbstractFileByPath(this.whisperDir)) {
      await this.app.vault.createFolder(this.whisperDir);
    }
    const modelPath = `${this.whisperDir}/ggml-tiny-q5_1.bin`;
    if (!this.app.vault.getAbstractFileByPath(modelPath)) {
      new import_obsidian.Notice("\u{1F4E5} \u6B63\u5728\u4E0B\u8F7D\u8BED\u97F3\u6A21\u578B(31MB)\uFF0C\u8BF7\u52FF\u5173\u95ED\u2026");
      await this.downloadFile(MODEL_URL, modelPath);
      new import_obsidian.Notice("\u2705 \u6A21\u578B\u4E0B\u8F7D\u5B8C\u6210");
    }
    const jsPath = `${this.whisperDir}/whisper-main.js`;
    if (!this.app.vault.getAbstractFileByPath(jsPath)) {
      await this.downloadFile(WHISPER_JS_URL, jsPath);
    }
    await this.loadWhisperEngine(jsPath);
    this.engineReady = true;
    new import_obsidian.Notice("\u2705 \u8BED\u97F3\u5F15\u64CE\u5C31\u7EEA");
  }
  async downloadFile(url, destPath) {
    const resp = await (0, import_obsidian.requestUrl)({ url });
    if (resp.status !== 200) {
      throw new Error(`\u4E0B\u8F7D\u5931\u8D25: HTTP ${resp.status}`);
    }
    await this.app.vault.createBinary(destPath, resp.arrayBuffer);
  }
  // 加载并执行 whisper-main.js（emscripten 单文件 WASM 模块）
  async loadWhisperEngine(jsPath) {
    const g = window;
    const bin = await this.app.vault.adapter.readBinary(jsPath);
    const code = new TextDecoder("utf-8").decode(bin);
    if (!g.Module || typeof g.Module !== "object") {
      g.Module = {};
    }
    g.Module.print = (t) => console.log("[whisper]", t);
    g.Module.printErr = (t) => console.error("[whisper]", t);
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("\u5F15\u64CE\u52A0\u8F7D\u8D85\u65F6")), 9e4);
      const check = () => {
        if (typeof g.Module.init === "function" && typeof g.Module.full_default === "function") {
          clearTimeout(timer);
          resolve();
        } else {
          setTimeout(check, 300);
        }
      };
      const orig = g.Module.onRuntimeInitialized;
      g.Module.onRuntimeInitialized = () => {
        if (typeof orig === "function")
          orig();
        check();
      };
      setTimeout(check, 300);
    });
    const fn = new Function(code);
    fn.call(g);
    await ready;
  }
  // ===== 转写 =====
  async selectAndTranscribe() {
    if (!this.engineReady) {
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
        console.error("\u8F6C\u5199\u5931\u8D25:", err);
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
    return await this.runWhisper(pcmData);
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
    var _a, _b;
    const g = window;
    if (typeof ((_a = g.Module) == null ? void 0 : _a.init) !== "function" || typeof ((_b = g.Module) == null ? void 0 : _b.full_default) !== "function") {
      throw new Error("\u8BED\u97F3\u5F15\u64CE\u672A\u52A0\u8F7D");
    }
    if (!this.fsModelLoaded) {
      const modelPath = `${this.whisperDir}/ggml-tiny-q5_1.bin`;
      const modelBin = await this.app.vault.adapter.readBinary(modelPath);
      try {
        g.Module.FS_unlink("whisper.bin");
      } catch (_) {
      }
      g.Module.FS_createDataFile("/", "whisper.bin", new Uint8Array(modelBin), true, true);
      this.fsModelLoaded = true;
    }
    if (!this.instance) {
      this.instance = g.Module.init("whisper.bin");
      if (!this.instance) {
        throw new Error("\u6A21\u578B\u52A0\u8F7D\u5931\u8D25");
      }
    }
    const text = g.Module.full_default(this.instance, pcmData, "zh", 4, false);
    if (!text) {
      throw new Error("\u672A\u8BC6\u522B\u5230\u6709\u6548\u6587\u5B57");
    }
    return String(text).trim();
  }
  // ===== 保存笔记 =====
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
