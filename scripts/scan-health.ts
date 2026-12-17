import { scanKey, scanRemote, route } from "../lib/scan-protocol";

async function check() {
  const key = scanKey(process.env);
  if (
    !key ||
    !(await scanRemote({ url: "http://127.0.0.1:8787" + route, key }))
  )
    process.exitCode = 1;
}
void check().catch(() => {
  process.exitCode = 1;
});
