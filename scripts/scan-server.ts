import { scanServer } from "../lib/scan-server";
import { scanKey } from "../lib/scan-protocol";
import { scanConfigured, cleanUpload, scannerHealthy } from "../lib/scanner";

const key = scanKey(process.env);
if (
  !key ||
  process.env.STORED_UPLOADS !== "socket" ||
  !scanConfigured() ||
  process.env.LOCAL_MAILBOX === "true"
) {
  throw Error("Scanner requires a dedicated secret and private ClamAV socket");
}
const server = scanServer(key, (data) =>
  data ? cleanUpload(data) : scannerHealthy(),
);
server.listen(
  8787,
  process.env.SCANNER_LISTEN === "container" ? "0.0.0.0" : "127.0.0.1",
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => server.close());
