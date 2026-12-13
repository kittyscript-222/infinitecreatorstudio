// Preserve the exact signed bytes. Bound memory even when the stream is fragmented.
export async function readLimited(req: Request, max: number) {
  const reader = req.body?.getReader();
  if (!reader) return null;
  const length = req.headers.get("content-length");
  try {
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > max)) {
      await reader.cancel();
      return null;
    }
    let data = Buffer.alloc(0),
      used = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done)
        return length === null || Number(length) === used
          ? data.subarray(0, used)
          : null;
      const next = used + value.byteLength;
      if (next > max || (length !== null && next > Number(length))) {
        await reader.cancel();
        return null;
      }
      if (next > data.length) {
        const larger = Buffer.alloc(
          Math.min(max, Math.max(next, data.length * 2, 4096)),
        );
        data.copy(larger, 0, 0, used);
        data = larger;
      }
      data.set(value, used);
      used = next;
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
