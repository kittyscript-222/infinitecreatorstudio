import { test } from "node:test";
import assert from "node:assert/strict";
import { studioMap, findTools } from "../app/studio-map";

test("Every studio destination explains a task and links to tools available to that role", () => {
  for (const member of [true, false]) {
    const tools = studioMap(member);
    const paths = new Set(tools.map((t) => t.href));
    assert.equal(paths.size, tools.length);
    for (const tool of tools) {
      assert.ok(tool.description.trim().length > 0);
      assert.ok(tool.related.length > 0);
      for (const url of tool.related) {
        assert.notEqual(url, tool.href);
        assert.ok(paths.has(url), tool.name + " → " + url);
      }
    }
  }
});
test("Member navigation excludes private inbox, contacts and management tools", () => {
  const restricted = studioMap(false).filter(
    (t) => !studioMap(true).some((v) => v.href === t.href),
  );
  assert.deepEqual(restricted.map((t) => t.href).sort(), [
    "/agency",
    "/agents",
    "/audience",
    "/audience/campaigns",
    "/automations",
    "/director",
    "/pipeline",
    "/settings/instagram",
    "/settings/posting-goals",
    "/store",
  ]);
});

test("Search prioritizes the tool itself over references in other descriptions", () => {
  const all = studioMap(false);
  for (const [query, href] of Object.entries({
    home: "/overview",
    discover: "/trends",
    stories: "/carousels",
    "saved posts": "/ideas",
    "brand kit": "/settings/design",
    "my content": "/content",
    slides: "/carousels",
    video: "/reels",
    "reel script": "/reel-scripts",
    teleprompter: "/reel-scripts",
    calendar: "/planner",
    carousel: "/carousels",
    "idea bank": "/ideas",
    design: "/settings/design",
    voice: "/onboarding",
    "posting goals": "/settings/posting-goals",
    "posts per day": "/settings/posting-goals",
    "customer avatar": "/customers",
    analytics: "/performance",
  })) {
    assert.equal(findTools(all, query)[0]?.href, href, query);
  }
  assert.deepEqual(findTools(studioMap(true), "dms"), []);
});

test("Script writing and video editing are separate Create destinations", () => {
  for (const member of [true, false]) {
    const create = studioMap(member).filter((t) => t.group === "Create");
    assert.ok(
      create.some(
        (t) => t.href === "/reel-scripts" && t.name === "Reel scripts",
      ),
    );
    assert.ok(
      create.some((t) => t.href === "/reels" && t.name === "Reel Studio"),
    );
  }
});
