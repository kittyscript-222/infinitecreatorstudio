import { remoteLimit, remoteScanner, scanRemote } from "./scan-protocol";
import { reportFailure } from "./failures";
import { createConnection } from "node:net";
import { once } from "node:events";
import { accessPolicy } from "./auth/access";

export function canvasEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.STORED_UPLOADS === "canvas" && accessPolicy(env).mode === "invite";
}

export function reelUploadLimit() {
  return process.env.STORED_UPLOADS === "remote" ? remoteLimit : 25_000_000;
}
export function storedUploadsDisabled() {
  if (process.env.STORED_UPLOADS === "remote")
    return !remoteScanner(process.env);
  return (
    process.env.VERCEL === "1" ||
    process.env.STORED_UPLOADS === "disabled" ||
    process.env.STORED_UPLOADS === "canvas"
  );
}

export async function uploadPolicyReady() {
  return (
    (process.env.STORED_UPLOADS !== "remote" && storedUploadsDisabled()) ||
    scannerHealthy()
  );
}

export function scanConfigured() {
  return (
    process.env.STORED_UPLOADS !== "remote" &&
    !storedUploadsDisabled() &&
    !!process.env.CLAMD_SOCKET?.startsWith("/")
  );
}
// Only this process talks to clamd, over its private Unix socket.
async function clamd(bytes?: Buffer) {
  const path = process.env.CLAMD_SOCKET;
  if (!path || !scanConfigured()) return false;
  const socket = createConnection({ path });
  const timer = setTimeout(() => socket.destroy(Error("Scan timeout")), 15000);
  try {
    await once(socket, "connect");
    const result = new Promise<boolean>((resolve) => {
      let reply = "";
      socket.on("error", () => resolve(false));
      socket.on("close", () => resolve(false));
      socket.on("data", (chunk) => {
        reply += chunk.toString("utf8");
        if (reply.length > 1024) return resolve(false);
        if (reply.includes("\0"))
          resolve(reply === (bytes ? "stream: OK\0" : "PONG\0"));
      });
    });
    if (!bytes) socket.write("zPING\0");
    else {
      socket.write("zINSTREAM\0");
      for (let i = 0; i < bytes.length; i += 65536) {
        const data = bytes.subarray(i, i + 65536),
          size = Buffer.alloc(4);
        size.writeUInt32BE(data.length);
        socket.write(size);
        if (!socket.write(data))
          await Promise.race([
            once(socket, "drain"),
            result.then(() => {
              throw Error("Scan ended early");
            }),
          ]);
      }
      socket.write(Buffer.alloc(4));
    }
    return await result;
  } catch (error) {
    reportFailure("upload.scan", error);
    return false;
  } finally {
    clearTimeout(timer);
    socket.destroy();
  }
}
async function inspect(bytes?: Buffer) {
  if (process.env.STORED_UPLOADS !== "remote") return clamd(bytes);
  const config = remoteScanner(process.env);
  if (!config) return false;
  try {
    const clean = await scanRemote(config, bytes);
    if (!clean) reportFailure("upload.scan", undefined);
    return clean;
  } catch (error) {
    reportFailure("upload.scan", error);
    return false;
  }
}
export const scannerHealthy = () => inspect();
export async function cleanUpload(bytes: Buffer) {
  if (
    storedUploadsDisabled() ||
    !bytes.length ||
    bytes.length > reelUploadLimit()
  )
    return false;
  if (
    process.env.STORED_UPLOADS !== "remote" &&
    !process.env.CLAMD_SOCKET &&
    process.env.NODE_ENV !== "production" &&
    process.env.LOCAL_MAILBOX === "true"
  )
    return true;
  return inspect(bytes);
}
