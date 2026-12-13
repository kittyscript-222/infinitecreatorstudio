export function sceneKey(
  env: Record<string, string | undefined> = process.env,
) {
  return env.REEL_SCENE_MATCHING === "true"
    ? env.ANTHROPIC_API_KEY?.trim()
    : undefined;
}
