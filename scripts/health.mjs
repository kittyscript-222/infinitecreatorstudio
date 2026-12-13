import { request } from "node:http";
const req = request(
  {
    hostname: "127.0.0.1",
    port: process.env.PORT || 3000,
    path: "/api/health/live",
    headers: { host: new URL(process.env.APP_URL).host },
    timeout: 3500,
  },
  (res) => {
    res.resume();
    if (res.statusCode !== 204) process.exitCode = 1;
  },
);
req.on("timeout", () => req.destroy());
req.on("error", () => {
  process.exitCode = 1;
});
req.end();
