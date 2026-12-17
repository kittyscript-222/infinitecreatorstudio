import { senderFor } from "../lib/commerce/senders";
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

test("workspace sender overrides are strict and isolated", () => {
  const id = "80000000-0000-4000-8000-000000000001";
  const client = { from: "team@example.test", address: "Test address" };
  const env = {
    EMAIL_FROM: "platform@example.test",
    WORKSPACE_EMAIL_SENDERS: JSON.stringify({ [id]: client }),
  };
  assert.deepEqual(senderFor(id, env), client);
  assert.equal(senderFor(id.replace(/1$/, "2"), env)?.from, env.EMAIL_FROM);
  assert.equal(senderFor(id, { ...env, WORKSPACE_EMAIL_SENDERS: "{" }), null);
  assert.equal(
    senderFor(id, {
      ...env,
      WORKSPACE_EMAIL_SENDERS: JSON.stringify({
        [id]: { ...client, replyTo: "a@example.test\r\nBcc: x@example.test" },
      }),
    }),
    null,
  );
});
test("legacy welcome journeys and alternate follow-up rules", () => {
  assert.equal(journey.parse({}).branches.length, 2);
  assert.equal(
    journey.safeParse({ branches: [{}, { message: "No tag" }] }).success,
    false,
  );
  assert.equal(
    journey.parse({ branches: [{ tag: " Readers " }, {}] }).branches[0].tag,
    "readers",
  );
});

import { reviewSchedule, dayMs } from "../lib/commerce/send-window";
test("send review shows local elapsed days and catches ambiguous hours, late steps and conflicts", () => {
  const start = Date.parse("2027-03-13T15:00Z"),
    now = start - dayMs;
  const preview = reviewSchedule(
    "2027-03-13T10:00",
    "America/New_York",
    [0, 2],
    [start + 3 * dayMs],
    now,
  );
  assert.equal(preview.slots[0].problem, "");
  assert.equal(preview.slots[1].at, "2027-03-15 11:00");
  assert.match(preview.slots[1].problem, /24 hours/);
  assert.ok(
    reviewSchedule("2027-11-07T01:30", "America/New_York", [0], [], now).error,
  );
  assert.ok(
    reviewSchedule("2027-03-14T02:30", "America/New_York", [0], [], now).error,
  );
  assert.ok(
    reviewSchedule("2027-03-13T15:00", "UTC", [0, 89], [], now - 1).slots[1]
      .problem,
  );
});
