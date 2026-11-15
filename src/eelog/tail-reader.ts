import type { ByteSource } from "./types.js";

// EE.log の追記差分の読み取り（D8）。スパイク T3 の spikes/eelog-observer/tail-reader.js の方式を型付きにしたもの:
// - 前回の読み取り位置からファイル末尾までだけを読む
// - サイズが読み取り位置より小さくなったら、ゲーム再起動とみなして位置・持ち越し・TextDecoder を初期化し、先頭から読む
// - 改行で終わっていない最後の行は次回へ持ち越す
// 読み取りは常にファイルの先頭から始める（ログイン行を得るため。先例は初回の読み込みを捨てていた）

// 1回の poll() で読む上限（D8 の Metrics）。超える分は次回へ持ち越す
export const MAX_POLL_BYTES = 4 * 1024 * 1024;

export interface TailReaderOptions {
  // サイズ縮小を検知したとき、その回の行を返す前に呼ぶ（解析側の EeLogParser.reset() をつなぐ）
  onReset?: () => void;
  maxPollBytes?: number;
}

export interface ReadPlan {
  start: number;
  end: number;
  reset: boolean;
}

// 今回読む範囲を決める（入出力を伴わない部分）
export function planRead(pos: number, size: number, maxBytes: number = MAX_POLL_BYTES): ReadPlan {
  const reset = size < pos;
  const start = reset ? 0 : pos;
  return { start, end: Math.min(size, start + maxBytes), reset };
}

export class TailReader {
  private readonly source: ByteSource;
  private readonly onReset: (() => void) | undefined;
  private readonly maxPollBytes: number;
  private pos = 0;
  private remainder = "";
  private decoder = new TextDecoder("utf-8");

  constructor(source: ByteSource, options: TailReaderOptions = {}) {
    const maxPollBytes = options.maxPollBytes ?? MAX_POLL_BYTES;
    if (!Number.isInteger(maxPollBytes) || maxPollBytes <= 0) {
      throw new RangeError("maxPollBytes は正の整数にしてください");
    }
    this.source = source;
    this.onReset = options.onReset;
    this.maxPollBytes = maxPollBytes;
  }

  // 次に読む位置（バイト）
  get position(): number {
    return this.pos;
  }

  // 前回の位置から末尾までを読み、改行で終わった行だけを返す（行末の \r は取り除く）
  async poll(): Promise<string[]> {
    const size = await this.source.size();
    const plan = planRead(this.pos, size, this.maxPollBytes);
    if (plan.reset) {
      this.remainder = "";
      this.decoder = new TextDecoder("utf-8");
      this.onReset?.();
    }
    let text = "";
    let next = plan.start;
    if (plan.end > plan.start) {
      // size() と read() の間にファイルが縮むと要求より短く返りうるので、実際に読めた長さだけ位置を進める
      const bytes = (await this.source.read(plan.start, plan.end)).subarray(0, plan.end - plan.start);
      // stream: true で、読み取りの境目で割れた多バイト文字を次回へ持ち越す
      text = this.decoder.decode(bytes, { stream: true });
      next += bytes.length;
    }
    this.pos = next;
    const parts = (this.remainder + text).split("\n");
    this.remainder = parts.pop() ?? "";
    return parts.map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
  }
}
