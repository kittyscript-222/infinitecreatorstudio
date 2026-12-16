import assert from "node:assert/strict";
import type { BrowserContext } from "playwright-core";

export async function voiceFlow(context: BrowserContext, origin: string) {
  const page = await context.newPage();
  try {
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(`
 window.SpeechRecognition=class {
 start(){
 if(window.deny){this.onerror({error:"not-allowed"});return}
 this.onresult({results:[{0:{transcript:"Try a softer light."},isFinal:true},{0:{transcript:"Place it"},isFinal:false}]});
 }
 stop(){
 this.onresult({results:[{0:{transcript:"Try a softer light."},isFinal:true},{0:{transcript:"Place it near the window. Use a white sheet to soften the shadows. Move closer for a brighter shot."},isFinal:true}]});
 this.onend()
 }
 abort(){window.aborted=(window.aborted||0)+1;this.onend()}
 }
 `);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const transcript = page.getByRole("dialog").getByRole("textbox");
    await page.goto(origin + "/carousels", { waitUntil: "networkidle" });
    if (await button("Skip guide").isVisible())
      await button("Skip guide").click();
    await page.keyboard.press("Control+k");
    const finder = page.getByRole("dialog", { name: "Search studio" });
    await finder.getByRole("searchbox").fill("calendar");
    await finder.getByRole("link", { name: /Planner/ }).click();
    await page
      .getByRole("heading", { name: "Your month, blocked out" })
      .waitFor();
    await button("Search studio").click();
    await finder.getByRole("searchbox").fill("dictate");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/carousels");
    const topic = page.locator("textarea[name=topic]:visible");
    await topic.fill("Original idea");
    await page
      .getByRole("region", { name: "Carousel style preview" })
      .getByText("Original idea")
      .waitFor();
    await button("Speak your carousel").click();
    await button("Start dictation").click();
    await button("Stop listening").waitFor();
    await page.keyboard.press("Escape");
    await page
      .getByRole("dialog", { name: "Voice notes" })
      .waitFor({ state: "hidden" });
    assert.equal(await page.evaluate("window.aborted"), 1);
    assert.equal(await topic.inputValue(), "Original idea");
    await button("Speak your carousel").click();
    await button("Start dictation").click();
    await button("Discard voice edits").click();
    await page
      .getByRole("dialog", { name: "Voice notes" })
      .waitFor({ state: "hidden" });
    assert.equal(await page.evaluate("window.aborted"), 2);
    assert.equal(await topic.inputValue(), "Original idea");
    await topic.fill("");
    await button("Speak your carousel").click();
    await page.evaluate("window.deny=true");
    await button("Start dictation").click();
    await page.getByText(/Microphone access blocked/).waitFor();
    await page.evaluate("window.deny=false");
    await button("Start dictation").click();
    await button("Stop listening").click();
    assert.equal((await transcript.inputValue()).match(/softer/g)?.length, 1);
    if (process.env.VOICE_SCREENSHOTS)
      await page.screenshot({ path: "/tmp/voice.png" });
    await transcript.fill(
      (await transcript.inputValue()).replace("softer", "warmer"),
    );
    await button("Use transcript").click();
    await button("Build carousel").click();
    await page.waitForURL("**/carousels/*", { timeout: 12000 });
    assert.equal(
      await page
        .getByRole("textbox", { name: "Slide 1", exact: true })
        .inputValue(),
      "Try a warmer light.",
    );
    await page.goto(origin + "/week", { waitUntil: "networkidle" });
    await button("Dictate weekly notes").click();
    await button("Start dictation").click();
    await button("Stop listening").click();
    await button("Use weekly notes").click();
    await button("Build carousel from notes · Free").click();
    await page
      .getByRole("link", { name: "Open carousel →", exact: true })
      .click({ timeout: 10000 });
    await page.waitForURL("**/carousels/*", { timeout: 12000 });
    assert.equal(
      await page
        .getByRole("textbox", { name: "Slide 1", exact: true })
        .inputValue(),
      "Try a softer light.",
    );
    console.log(
      "Simulated speech, permission handling, review and both carousel flows passed",
    );
  } finally {
    await page.close();
  }
}
