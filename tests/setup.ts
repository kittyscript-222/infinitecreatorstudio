import { localBenchmark } from "../scripts/local-benchmark";

// Refuse both non-local connection strings before loading any test modules.
localBenchmark();
globalThis.fetch = async () => {
  throw new Error("Tests must supply a simulated provider response");
};
