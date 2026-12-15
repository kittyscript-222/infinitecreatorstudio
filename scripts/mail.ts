import { track } from "../lib/trace";
import { deliveryReady, dueMail, dispatch } from "../lib/commerce/mail";
import { pool } from "../lib/db/scoped";
async function main() {
  if (!deliveryReady()) {
    console.log("Email delivery disabled");
    return;
  }
  for (const job of await dueMail())
    if ((await dispatch(job)) === false) {
      console.warn("Email deferred or failed");
      process.exitCode = 1;
    }
}
track("worker.mail", main)
  .catch(() => {
    console.error("Email worker failed");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
