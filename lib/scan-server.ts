import { createServer, type IncomingMessage } from "node:http";
import {
  digest,
  matches,
  remoteLimit,
  route,
  sign,
  skew,
} from "./scan-protocol";
import { reportFailure } from "./failures";

function header(req: IncomingMessage, name: string) {
  const value = req.headers[name];
  return typeof value === "string" ? value : undefined;
}
export function scanServer(
  key: string,
  inspect: (data?: Buffer) => Promise<boolean>,
) {
  const seen = new Map<string, number>();
  let active = 0;
  const server = createServer(
    { maxHeaderSize: 4096, requestTimeout: 12_000, headersTimeout: 5000 },
    async (req, res) => {
      res.setHeader("cache-control", "no-store");
      res.setHeader("connection", "close");
      function finish(status: number) {
        res.writeHead(status);
        res.end();
      }
      if (req.url !== route || req.method !== "POST") return finish(404);
      const ticket = header(req, "x-scan-ticket");
      if (
        !ticket ||
        !/^\d{13}\.[0-9a-f]{32}\.(0|[1-9]\d{0,6})\.[a-f0-9]{64}$/.test(
          ticket,
        ) ||
        !matches(header(req, "x-scan-signature"), sign(key, "request", ticket))
      )
        return finish(401);
      const [stamp, nonce, length, hash] = ticket.split(".");
      const now = Date.now();
      if (Math.abs(now - Number(stamp)) > skew) return finish(401);
      if (
        req.headers["content-type"] !== "application/octet-stream" ||
        req.headers["transfer-encoding"] ||
        req.headers["content-encoding"] ||
        req.headers["content-length"] !== length ||
        Number(length) > remoteLimit
      )
        return finish(400);
      for (const [n, expiry] of seen) if (expiry < now) seen.delete(n);
      if (seen.has(nonce)) return finish(409);
      if (active >= 4 || seen.size >= 4096) return finish(503);
      seen.set(nonce, Number(stamp) + skew);
      active++;
      const timeout = setTimeout(() => req.destroy(), 10_000);
      try {
        const data = Buffer.alloc(Number(length));
        let offset = 0;
        for await (const chunk of req) {
          if (offset + chunk.length > data.length) return finish(400);
          offset += chunk.copy(data, offset);
        }
        clearTimeout(timeout);
        if (offset !== data.length || !matches(hash, digest(data)))
          return finish(400);
        if (!(await inspect(data.length ? data : undefined)))
          return finish(503);
        res.setHeader("x-scan-proof", sign(key, "clean", ticket));
        finish(204);
      } catch (error) {
        reportFailure("upload.scan", error);
        if (!res.headersSent && !res.destroyed) finish(503);
      } finally {
        clearTimeout(timeout);
        active--;
      }
    },
  );
  server.maxConnections = 32;
  return server;
}
