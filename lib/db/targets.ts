const production = "rqpjxbajjkpjxyruoska";
const staging = "wkuxjkcsiymolquqlwvx";

export function matchesDeployment(env: Record<string, string | undefined>) {
  const stageProject =
    env.VERCEL_PROJECT_ID === "prj_Z99cSsH6lT51qPcLotVZmqIpe8AG";
  const liveProject =
    env.VERCEL_PROJECT_ID === "prj_FioAWe3yC9BnoztCBTpaCAeUMJbd";
  if (env.VERCEL_PROJECT_ID && !stageProject && !liveProject) return false;
  const target = env.VERCEL_TARGET_ENV ?? env.VERCEL_ENV;
  if (target === "production" && env.VERCEL_ENV === "production") {
    const stageHost =
      env.APP_URL === "https://infinitecreatorstudio-staging.vercel.app";
    if ((stageProject && !stageHost) || (liveProject && stageHost))
      return false;
    if (stageHost) return poolerReady(env.DATABASE_URL, staging);
    return (
      env.APP_URL === "https://www.infinitecreatorstudio.io" &&
      poolerReady(env.DATABASE_URL, production)
    );
  }
  if (
    (target === "preview" || target === "staging") &&
    env.VERCEL_ENV === "preview"
  )
    return poolerReady(env.DATABASE_URL, staging);
  return false;
}

export function poolerReady(raw: string | undefined, expected?: string) {
  try {
    const url = new URL(raw!);
    const ref = /^studio_app\.([a-z0-9]+)$/.exec(url.username);
    return (
      ["postgresql:", "postgres:"].includes(url.protocol) &&
      !!ref &&
      (!expected || ref[1] === expected) &&
      !!url.password &&
      /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) &&
      (url.port === "5432" || !url.port) &&
      url.pathname === "/postgres" &&
      url.search === "?sslmode=verify-full" &&
      !url.hash
    );
  } catch {
    return false;
  }
}
