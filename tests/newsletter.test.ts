import { test } from "node:test";
import assert from "node:assert/strict";
import {
  draft,
  journey,
  options,
  personalize,
  renderLetter,
} from "../lib/commerce/letters";
import { readContacts } from "../lib/commerce/contacts";
import { writeLetter } from "../lib/ai/newsletter";

test("newsletter settings reject unsafe links, malformed subject tests and unordered sequences", () => {
  const letter = {
    subject: "My subject",
    body: "A message",
    button: "Read more",
  };
  assert.equal(
    draft.safeParse({ ...letter, alternate: "MY SUBJECT" }).success,
    false,
  );
  assert.equal(
    draft.safeParse({ ...letter, alternate: "Test", button: "" }).success,
    false,
  );
  for (const link of [
    "javascript:alert(1)",
    "http://example.com",
    "https://a@b.com",
    'https://a.com/"',
  ])
    assert.equal(
      draft.safeParse({ ...letter, link, destination: "External" }).success,
      false,
    );
  assert.equal(journey.safeParse({ days: [0, 3, 2] }).success, false);
  assert.deepEqual(journey.parse({}).days, [0, 2, 5]);
  assert.deepEqual(journey.parse({ days: [0, "3", "8"] }).days, [0, 3, 8]);
});
test("personalization treats names as text, escapes injected markup and includes the footer", () => {
  const body = personalize(
    "Hi {{first_name}}!\n\nA second paragraph.",
    "<script> Doe",
  );
  const rendered = renderLetter(
    options.parse({ button: "Shop & learn" }),
    "B & C",
    "Subject",
    body,
    "https://example.com",
    "https://example.com/leave",
    "Address",
  );
  assert.ok(rendered.includes("Hi &lt;script&gt;!"));
  assert.ok(!rendered.includes("<script>"));
  assert.match(rendered, /Address.*Unsubscribe/);
  assert.match(rendered, /Shop &amp; learn/);
  assert.equal(personalize("Hello {{first_name}}", " "), "Hello there");
});
test("CSV import rejects mixed consent, duplicate addresses, unsupported fields and oversize batches", () => {
  for (const csv of [
    "email,status\na@example.test,unsubscribed",
    "email\na@example.test\nA@example.test",
    "email,secret\na@example.test,abc",
    "email\n" +
      Array.from({ length: 501 }, (_, i) => i + "@example.test").join("\n"),
  ])
    assert.throws(() => readContacts(csv));
});
test("newsletter writing uses only supplied notes and voice and validates returned copy", async () => {
  const input = { notes: "A lamp", reader: "Creators", voice: "Plain" };
  const copy = {
    subject: "Set the lamp",
    body: "Start here.",
    preheader: "Light",
  };
  const generated = await writeLetter(input, async (_, init) => {
    const sent = JSON.parse(String(init?.body));
    assert.deepEqual(JSON.parse(sent.messages[0].content), input);
    return Response.json({ content: [{ text: JSON.stringify(copy) }] });
  });
  assert.deepEqual(generated, copy);
  await assert.rejects(() =>
    writeLetter(input, async () =>
      Response.json({ content: [{ text: "{}" }] }),
    ),
  );
});
