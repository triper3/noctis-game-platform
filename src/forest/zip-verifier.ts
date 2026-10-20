import { sha256 } from "@noble/hashes/sha2.js";
import { PART_LIMIT, SHA_PATTERN } from "./download-manifest.ts";

/** Incremental whole-file verification before a browser commits its disk writer. */
export function createForestZipVerifier(totalBytes: number, expectedSHA: string) {
  if (!Number.isSafeInteger(totalBytes) || totalBytes <= 0 || !SHA_PATTERN.test(expectedSHA)) throw new Error("完整游戏包校验信息不正确。");
  const hash = sha256.create();
  let received = 0;
  let finished = false;
  return {
    update(bytes: ArrayBuffer) {
      if (finished || bytes.byteLength === 0 || bytes.byteLength > PART_LIMIT || received + bytes.byteLength > totalBytes) throw new Error("完整游戏包大小不一致。");
      hash.update(new Uint8Array(bytes)); received += bytes.byteLength;
    },
    finish() {
      if (finished) throw new Error("游戏包已经核对。");
      finished = true;
      const digest = Array.from(hash.digest(), value => value.toString(16).padStart(2, "0")).join("");
      if (received !== totalBytes || digest !== expectedSHA.toLowerCase()) throw new Error("完整 ZIP 的大小或 SHA256 不一致，下载已停止。");
      return digest;
    },
  };
}
