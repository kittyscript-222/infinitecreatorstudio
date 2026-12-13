export function localBenchmark() {
  const db = process.env.DATABASE_URL,
    admin = process.env.DIRECT_DATABASE_URL;
  if (
    process.env.LOCAL_MAILBOX !== "true" ||
    !db ||
    !admin ||
    !/^postgres:\/\/studio_app:[a-f0-9]{64}@127\.0\.0\.1:55432\/postgres$/.test(
      db,
    ) ||
    !/^postgres:\/\/postgres:[a-f0-9]{64}@127\.0\.0\.1:55432\/postgres$/.test(
      admin,
    )
  )
    throw Error("Local fixtures only");
  return { db, admin };
}
