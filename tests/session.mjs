import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const base = process.env.TEST_URL || "http://127.0.0.1:3317";
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await chromium.launch({ channel: "msedge", headless: true });
const owner = await browser.newPage({
  viewport: { width: 1360, height: 970 },
  permissions: ["clipboard-read", "clipboard-write"],
});
const guest = await browser.newPage({ viewport: { width: 390, height: 840 } });
const button = (p, name) =>
  p.getByRole("button", { name, exact: true }).first();
const click = (p, name) => button(p, name).click();
const toggle = (name) => owner.getByRole("switch", { name, exact: true });
const see = (p, text) => p.getByText(text, { exact: true }).first().waitFor();
const readCode = async () => await owner.locator("output").innerText();
const msg =
  "Here are the lecture notes for Monday. Start with the section on light and color.";
const next =
  "I added the diagrams too. You can find the reference here: https://www.nasa.gov/";
try {
  for (const p of [owner, guest]) {
    p.setDefaultTimeout(11000);
    p.on("pageerror", (e) => console.log(e.message));
  }
  await owner.goto(base);
  await owner.getByLabel("Message", { exact: true }).fill(msg);
  await owner
    .locator("input[type=file]")
    .setInputFiles("public/samples/Lecture Notes.pdf");
  await click(owner, "Share");
  const code = await readCode();
  assert.match(code, /^\d{6}$/);
  await click(owner, "Copy link");
  const url = await owner.evaluate(() => navigator.clipboard.readText());
  assert.equal(
    url,
    base + "/s/" + code + "/" + new URL(owner.url()).pathname.split("/").pop(),
  );
  assert.equal(await owner.locator(".roleTag").innerText(), "User");
  assert.equal(await owner.locator("article b").innerText(), "User");
  const tab = owner.context().waitForEvent("page");
  await owner.getByRole("link", { name: "Preview as recipient" }).click();
  const view = await tab;
  await see(view, msg);
  assert.equal(view.url(), url);
  assert.equal(await view.locator(".roleTag").innerText(), "Recipient");
  assert.equal(await view.getByRole("switch").count(), 0);
  assert.equal(await view.evaluate(() => window.opener === null), true);
  assert.equal(await view.getByLabel("New message").count(), 0);
  await view.close();
  await guest.goto(url);
  await see(guest, msg);
  assert.equal(await guest.getByLabel("New message").count(), 0);
  const request = async (action) => {
    const form = new FormData();
    form.set("data", JSON.stringify({ action, code, text: "sample" }));
    return (
      await fetch(base + "/api", {
        method: "POST",
        headers: { "x-notedrop": "1" },
        body: form,
      })
    ).status;
  };
  for (const a of ["edit", "post", "permissions", "destroy", "upload"])
    assert.equal(await request(a), 403);
  console.log("Share link and access controls passed");
  await owner.getByLabel("New message").fill(next);
  await owner
    .getByLabel("Attach files")
    .setInputFiles("public/samples/Design Mockup.png");
  await click(owner, "Send");
  await guest
    .getByText("Design Mockup.png", { exact: false })
    .first()
    .waitFor();
  assert.equal(
    await guest.locator("article a").getAttribute("href"),
    "https://www.nasa.gov/",
  );
  const draft = owner.getByLabel("New message");
  await draft.fill("Keep this draft");
  await owner
    .getByLabel("Attach files")
    .setInputFiles("public/samples/Study Materials.zip");
  await owner
    .getByRole("button", { name: /^Design Mockup.png/ })
    .first()
    .click();
  await owner.getByRole("img", { name: "Design Mockup.png" }).waitFor();
  await click(owner, "Back");
  await draft.waitFor();
  await owner.goForward();
  await owner.getByRole("img", { name: "Design Mockup.png" }).waitFor();
  await click(owner, "Back");
  await draft.waitFor();
  assert.equal(await draft.inputValue(), "Keep this draft");
  assert(await button(owner, "Remove Study Materials.zip").isVisible());
  console.log(
    "Draft and attachment preserved across file preview and browser navigation",
  );
  await owner.reload();
  await see(owner, msg);
  assert.equal(await readCode(), code);
  await owner.goto(base);
  await see(owner, msg);
  assert.equal(await readCode(), code);
  await owner.waitForTimeout(650);
  await owner.screenshot({ path: "test-results/owner.png", fullPage: true });
  await guest.screenshot({ path: "test-results/guest.png", fullPage: true });
  await owner.setViewportSize({ width: 375, height: 840 });
  assert(await toggle("Edit messages").isHidden());
  await owner.locator(".accessSummary").click();
  assert(await toggle("Edit messages").isVisible());
  assert.equal(
    await toggle("Edit messages").getAttribute("aria-checked"),
    "false",
  );
  assert.equal(
    await toggle("Upload files").getAttribute("aria-checked"),
    "false",
  );
  assert.equal(
    await toggle("Download files").getAttribute("aria-checked"),
    "true",
  );
  await click(owner, "Close share");
  await click(owner, "Cancel");
  assert.equal(await readCode(), code);
  await owner.screenshot({
    path: "test-results/mobile-controls.png",
    fullPage: true,
  });
  assert(
    await owner.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await owner.setViewportSize({ width: 1360, height: 970 });
  console.log(
    "Live updates, file append, same code on reload and return passed",
  );
  await toggle("Edit messages").click();
  await click(guest, "Edit message");
  await guest
    .getByRole("dialog")
    .locator("textarea")
    .fill("The diagrams are ready.");
  await click(guest, "Save changes");
  await see(owner, "The diagrams are ready.");
  await click(guest, "Edit message");
  await toggle("Edit messages").click();
  await see(guest, "Editing is now off.");
  assert(await button(guest, "Save changes").isDisabled());
  assert.equal(await request("edit"), 403);
  await click(guest, "Close");
  await guest.goto(base);
  await click(guest, "Enter code");
  await guest.getByLabel("Code", { exact: true }).fill(code);
  await click(guest, "Open");
  await see(guest, "The diagrams are ready.");
  console.log("Recipient edits, revocation and code entry passed");
  await click(owner, "Close share");
  await owner
    .getByRole("dialog")
    .getByRole("button", { name: "Close share" })
    .click();
  await owner.locator(".compose").waitFor();
  await see(guest, "Share closed");
  assert.equal(await request("get"), 404);
  console.log("Close and revocation passed");
} finally {
  await browser.close();
}
