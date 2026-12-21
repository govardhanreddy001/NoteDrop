import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
const browser = await chromium.launch({ channel: "msedge", headless: true });
const base = process.env.TEST_URL || "http://127.0.0.1:3317";
const click = (page, name) =>
  page.getByRole("button", { name, exact: true }).click();
try {
  const sender = await browser.newPage({
    viewport: { width: 1440, height: 930 },
  });
  const recipient = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  for (const page of [sender, recipient]) {
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => console.log(e.message.slice(0, 80)));
    page.on("response", (r) => {
      if (r.status() >= 400)
        console.log("Failed HTTP", r.status(), new URL(r.url()).hostname);
    });
    await page.goto(base);
    await page.locator(".compose").waitFor();
    await page.waitForTimeout(600);
    await page.screenshot({
      path: page === sender ? "desktop.png" : "phone.png",
      fullPage: true,
    });
  }
  for (const files of [false, true]) {
    if (files)
      await sender
        .locator("input[type=file]")
        .setInputFiles([
          "public/samples/Lecture Notes.pdf",
          "public/samples/Design Mockup.png",
        ]);
    else await sender.getByLabel("Message").fill("NoteDrop live test ✓");
    await click(sender, "Share");
    await sender.locator("output,form [role=alert]").first().waitFor();
    if (!(await sender.locator("output").count()))
      throw Error(
        await sender.locator("form [role=alert]").first().innerText(),
      );
    const code = await sender.locator("output").innerText();
    assert.match(code, /^[0-9]{6}$/);
    assert(
      !(await sender.getByText(/QR code|recipient link|admin link/i).count()),
    );
    try {
      await recipient.goto(base);
      await click(recipient, "Enter code");
      const field = recipient.getByLabel("Code", { exact: true });
      assert.equal(await field.getAttribute("inputmode"), "numeric");
      await field.fill("a0b001");
      assert.equal(await field.inputValue(), "0001");
      await field.fill("001234");
      assert.equal(await field.inputValue(), "001234");
      await recipient.getByLabel("Code", { exact: true }).fill(code);
      await click(recipient, "Open");
      if (!files)
        await recipient
          .getByText("NoteDrop live test ✓", { exact: true })
          .waitFor();
      else {
        await recipient.getByText("Lecture Notes.pdf").first().waitFor();
        const evt = recipient.waitForEvent("download");
        await click(recipient, "Download all");
        const downloaded = await evt;
        const contents = unzipSync(readFileSync(await downloaded.path()));
        for (const name of ["Lecture Notes.pdf", "Design Mockup.png"])
          assert(
            Buffer.from(contents[name]).equals(
              readFileSync("public/samples/" + name),
            ),
          );
      }
      console.log(
        files
          ? "Uploaded and retrieved both files through signed URLs in a ZIP"
          : "Code-only message round trip passed",
      );
    } finally {
      await click(sender, "Manage");
      await click(sender, "Settings");
      await click(sender, "Delete space");
      await click(sender, "Delete space");
      await sender.locator(".compose").waitFor();
      console.log("Cleaned up test data");
    }
  }
} finally {
  await browser.close();
}
