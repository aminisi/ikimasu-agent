import { open } from "node:fs/promises";
import path from "node:path";
import type { ClearRead } from "../eelog/mission-clear.js";
import { EeLogParser } from "../eelog/parser.js";
import { TailReader } from "../eelog/tail-reader.js";
import type { ByteSource, EeLogSnapshot } from "../eelog/types.js";

// EE.log の fs での読み取り（D9）。ByteSource の fs 実装と、2秒ごとの差分読み・解析をつなぐ部分

// EE.log の読み取り間隔（D9）
export const POLL_INTERVAL_MS = 2_000;

// %LOCALAPPDATA%\Warframe\EE.log。環境変数 IKIMASU_EELOG_PATH で差し替えられる（テスト用 — D9）
export function eeLogPathFromEnv(env: NodeJS.ProcessEnv): string {
  const override = env.IKIMASU_EELOG_PATH?.trim();
  if (override) return override;
  const base = env.LOCALAPPDATA?.trim() || path.join(env.USERPROFILE ?? env.HOME ?? ".", "AppData", "Local");
  return path.join(base, "Warframe", "EE.log");
}

// 読むたびに開いて閉じる。ゲームの再起動でファイルが作り直されても、古いファイルを掴み続けない
// （ゲームの起動中に共有違反にならないことは CTX - Node.js fs による EE.log の読み取り で実測）
export class FileByteSource implements ByteSource {
  // 直近の size() で読んだ更新時刻（fs.stat の mtimeMs）。まだ読んでいなければ null。課題のクリアの照合が起動時刻の推定に使う（D81）
  modifiedMs: number | null = null;

  constructor(private readonly file: string) {}

  async size(): Promise<number> {
    const handle = await open(this.file, "r");
    try {
      const stat = await handle.stat();
      this.modifiedMs = stat.mtimeMs;
      return stat.size;
    } finally {
      await handle.close();
    }
  }

  async read(start: number, end: number): Promise<Uint8Array> {
    const handle = await open(this.file, "r");
    try {
      const buffer = new Uint8Array(Math.max(0, end - start));
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, start + offset);
        // 読んでいる間にファイルが縮んだら、読めた分だけ返す
        if (bytesRead === 0) break;
        offset += bytesRead;
      }
      return buffer.subarray(0, offset);
    } finally {
      await handle.close();
    }
  }
}

export interface EeLogPollResult {
  // ファイルを開けたか。false なら snapshot は前回のまま
  found: boolean;
  snapshot: EeLogSnapshot;
  // 課題のクリアの照合に渡す今回の行（D81）。解析器に渡したのと同じ行。開けなかったときは null
  read: ClearRead | null;
}

// 読み取り元。更新時刻を持つもの（FileByteSource）なら、それを照合の起動時刻の推定に使う
export type WatchedSource = ByteSource & { readonly modifiedMs?: number | null };

// TailReader と EeLogParser をつないだもの。poll() を2秒ごとに呼ぶ
export class EeLogWatcher {
  private readonly parser = new EeLogParser();
  private readonly reader: TailReader;
  private readonly source: WatchedSource;
  // 直近の size() の値。読み終えた位置と比べて、ファイルの末尾に追いついたかを決める
  private lastSize = 0;
  // 最初の読み込みの途中か（読み取りの開始時とファイルの縮小の直後から、末尾に追いつくまで — D81）
  private existing = true;

  // maxPollBytes は1回に読む上限の差し替え口（テスト用。省けば MAX_POLL_BYTES）
  constructor(source: WatchedSource, options: { maxPollBytes?: number } = {}) {
    this.source = source;
    const sized: ByteSource = {
      size: async () => (this.lastSize = await source.size()),
      read: (start, end) => source.read(start, end),
    };
    this.reader = new TailReader(sized, {
      maxPollBytes: options.maxPollBytes,
      onReset: () => {
        this.parser.reset();
        this.existing = true;
      },
    });
  }

  async poll(): Promise<EeLogPollResult> {
    let lines: string[];
    try {
      lines = await this.reader.poll();
    } catch (err) {
      // ファイルが無い・開けないときは読み取りを止めず、次の周期で確かめ直す（D9）
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "EBUSY" || code === "EPERM" || code === "EACCES" || code === "EISDIR") {
        return { found: false, snapshot: this.parser.snapshot(), read: null };
      }
      throw err;
    }
    this.parser.feed(lines);
    const caughtUp = this.reader.position >= this.lastSize;
    const read: ClearRead = { lines, existing: this.existing, caughtUp, fileModifiedMs: this.source.modifiedMs ?? null };
    if (caughtUp) this.existing = false;
    return { found: true, snapshot: this.parser.snapshot(), read };
  }
}
