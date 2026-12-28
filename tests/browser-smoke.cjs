const { chromium } = require(process.env.CONNECT_PLAYWRIGHT_MODULE || "playwright-core");
const assert = require("node:assert/strict");

async function audit(page) {
  const source = process.env.CONNECT_AXE_SCRIPT;
  if (!source) return;
  await page.addScriptTag({ path: source });
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run({ runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] });
    return result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }));
  });
  assert.deepEqual(violations, []);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CONNECT_CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
  try {
    for (const width of [390, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 850 } });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("https://connect.facebook.net/en_US/sdk.js", route => route.fulfill({
        contentType: "application/javascript",
        body: `window.FB = { init() {}, login(callback, options) {
          if (options.response_type !== "code") throw new Error("Expected code flow");
          window.dispatchEvent(new MessageEvent("message", {
            origin: "https://www.facebook.com",
            data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "FINISH",
              data: { waba_id: "123456", phone_number_id: "234567" } })
          }));
          callback({ authResponse: { code: "browser-code-fixture" } });
        } };`
      }));
      let savedDraft;
      await page.route("https://checkout.razorpay.com/v1/checkout.js", route => route.fulfill({
        contentType: "application/javascript",
        body: `window.Razorpay = class {
          constructor(options) { this.options = options; }
          open() { this.options.handler({ razorpay_payment_id: "pay_fixture", razorpay_signature: "b".repeat(64) }); }
        };`
      }));
      let captured = false;
      await page.route("https://server.nextdimensioncustoms.in/**", async route => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        let data;
        if (path.endsWith("/auth/login")) data = { token: "test-only" };
        else if (path.endsWith("/organizations")) data = [{ id: "test-org", name: "Browser test organization", status: "active" }];
        else if (path.endsWith("/dashboard")) data = { organization: { id: "test-org", name: "Browser test organization", role: "owner", status: "active" },
          messageMetrics: { received: 9, submitted: 6, delivered: 4, read: 2, failed: 1, uncertain: 0 } };
        else if (path.endsWith("/wallet/recharges")) {
          data = request.method() === "POST" ? { id: "test-checkout", amountPaise: 11800, keyId: "test-key", providerOrder: "order_fixture" }
            : { enabled: true, items: captured ? [{ id: "test-checkout", status: "paid", reconciled: true, walletCreditPaise: 10000 }] : [] };
        } else if (path.endsWith("/wallet/recharges/test-checkout/verify")) {
          assert.equal(request.postDataJSON().paymentId, "pay_fixture");
          captured = true;
          data = { reconciled: true };
        } else if (path.endsWith("/wallet/recharges/test-checkout/invoice")) data = { name: "fixture.pdf", content: "dGVzdA==" };
        else if (path.endsWith("/wallet/transactions")) data = {
          items: [{ reference: "Browser recharge reference", kind: "recharge", amount_paise: 10000,
            created_at: "2025-01-01T12:00:00.000Z" }], next: null
        };
        else if (path.endsWith("/wallet")) data = { available_paise: 10000, reserved_paise: 0, total_paise: 10000 };
        else if (path.endsWith("/campaigns/drafts")) data = { senders: [{ id: "1234567890", label: "Support" }], drafts: [] };
        else if (path.endsWith("/campaigns/quote")) {
          const details = request.postDataJSON();
          assert.deepEqual(details.recipients, ["test-contact"]);
          data = { recipientCount: 1, estimatePaise: 35, body: "Your order is ready." };
        }
        else if (path.endsWith("/whatsapp/accounts")) data = { accounts: [], senders: [], signupAvailable: true };
        else if (path.endsWith("/whatsapp/signup")) data = { appId: "12345", configId: "67890", version: "v24.0", challenge: "test-challenge" };
        else if (path.endsWith("/whatsapp/link")) {
          assert.deepEqual(request.postDataJSON(), { challenge: "test-challenge", code: "browser-code-fixture", wabaId: "123456", senderId: "234567" });
          data = { accountId: "123456", senderId: "234567" };
        }
        else if (path.endsWith("/team/accept")) data = { organizationId: "test-org" };
        else if (path.endsWith("/team/invitations")) {
          assert.equal(request.postDataJSON().username, "local-user");
          data = { token: "a".repeat(43), expiresAt: "2030-01-01T12:00:00.000Z" };
        } else if (path.endsWith("/team")) data = [{ id: "fixture", role: "owner", username: "test-owner", self: true }];
        else if (path.endsWith("/templates/drafts")) {
          if (request.method() === "POST") {
            savedDraft = { ...request.postDataJSON(), id: "draft-test", revision: 1, state: "draft", sender_id: "1234567890" };
            data = { id: savedDraft.id, revision: 1 };
          } else data = { drafts: savedDraft ? [savedDraft] : [], senders: [{ id: "1234567890", label: "Support" }] };
        } else if (path.endsWith("/templates/drafts/draft-test/submit")) {
          assert.equal(request.postDataJSON().revision, 1);
          savedDraft.state = "submitted";
          data = { state: "submitted" };
        }
        else if (path.endsWith("/templates/sync")) {
          assert.equal(request.postDataJSON().senderId, "1234567890");
          data = { synced: 1, next: null };
        } else if (path.endsWith("/templates")) data = {
          senders: [{ id: "1234567890", label: "Support" }], senderId: "1234567890", canSync: true,
          items: [{ provider_id: "123456", name: "order_update", language: "en_US", category: "UTILITY", status: "APPROVED",
            components: [{ type: "BODY", text: "Your order is ready." }] }]
        };
        else if (path.endsWith("/inbox/reply")) {
          assert.equal(request.postDataJSON().body, "Browser test reply");
          data = { status: "submitted" };
        } else if (path.endsWith("/inbox")) {
          data = new URL(request.url()).searchParams.has("senderId")
            ? { messages: [{ direction: "inbound", status: "received", body: "Browser test message", created_at: "2025-01-01T12:00:00.000Z" }], canSend: true }
            : { threads: [{ sender_id: "1234567890", phone: "+919876543211", label: "Support" }] };
        } else if (path.endsWith("/contacts/import")) {
          const { preview, rows } = request.postDataJSON();
          assert.deepEqual(rows, [{ name: "Test, Import", phone: "+919876543211" }]);
          data = preview ? { errors: [], eligible: 1, skipped: 0 } : { errors: [], imported: 1, skipped: 0 };
        } else if (path.endsWith("/contacts/export")) data = {
          items: [{ name: "=unsafe", phone: "+919876543211" }], next: null
        };
        else if (path.endsWith("/contacts")) data = {
          total: 1, page: 1, size: 25, items: [{ id: "test-contact", name: "Test contact", phone: "+919876543210", consent_at: "2025-01-01T00:00:00.000Z" }]
        };
        else return route.abort();
        await route.fulfill({ json: { success: true, data } });
      });
      await page.goto("http://127.0.0.1:3100/");
      assert.equal(await page.locator("h1").count(), 1);
      await audit(page);
      await page.getByRole("button", { name: "Light theme" }).click();
      assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      assert.equal(await fits(), true);
      await page.getByRole("link", { name: "Open your workspace" }).click();
      await audit(page);
      await page.getByLabel("Username").fill("test-user");
      await page.getByLabel("Password").fill("test-only");
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: "Browser test organization" }).waitFor();
      await page.locator("#message-metric-received").getByText("9", { exact: true }).waitFor();
      await page.locator("#wallet-available").getByText("₹100.00").waitFor();
      await page.getByLabel("Credits in INR", { exact: true }).fill("100");
      await page.getByRole("button", { name: "Recharge wallet", exact: true }).click();
      await page.getByText("Payment verified and wallet credited.", { exact: true }).waitFor();
      const invoiceEvent = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download invoice", exact: true }).click();
      assert.equal((await invoiceEvent).suggestedFilename(), "fixture.pdf");
      await page.getByText("Wallet transactions", { exact: true }).click();
      await page.getByText("Browser recharge reference", { exact: false }).waitFor();
      await page.getByRole("link", { name: "Contacts" }).click();
      await page.getByRole("cell", { name: "Test contact", exact: true }).waitFor();
      assert.equal(await page.getByRole("table", { name: "Organization contacts" }).count(), 1);
      await audit(page);
      await page.getByLabel("CSV file").setInputFiles({
        name: "contacts.csv", mimeType: "text/csv", buffer: Buffer.from('name,phone\r\n"Test, Import",+919876543211')
      });
      await page.getByRole("button", { name: "Preview import" }).click();
      await page.getByText("1 ready to import.", { exact: false }).waitFor();
      await page.getByRole("button", { name: "Import contacts" }).click();
      await page.getByText("1 imported. 0 skipped.").waitFor();
      const downloadEvent = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download CSV" }).click();
      const download = await downloadEvent;
      const { readFile } = require("node:fs/promises");
      assert.match(await readFile(await download.path(), "utf8"), /'=unsafe/);
      await page.getByRole("link", { name: "Inbox", exact: true }).click();
      await page.getByLabel("Conversation", { exact: true }).selectOption("1234567890:+919876543211");
      await page.getByText("Browser test message").waitFor();
      await page.getByLabel("Reply", { exact: true }).fill("Browser test reply");
      await audit(page);
      await page.getByRole("button", { name: "Send reply" }).click();
      await page.getByText("Reply submitted.").waitFor();
      await page.getByRole("link", { name: "Templates", exact: true }).click();
      await page.getByText("Your order is ready.").waitFor();
      await audit(page);
      await page.getByRole("button", { name: "Synchronize templates", exact: true }).click();
      await page.getByText("Synchronized 1 templates.").waitFor();
      await page.getByLabel("Template name", { exact: true }).fill("shipping_update");
      await page.getByLabel("Template language", { exact: true }).fill("en_US");
      await page.getByLabel("Template body", { exact: true }).fill("Your order has shipped.");
      await page.getByText("Your order has shipped.", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Save draft", exact: true }).click();
      await page.getByText("Draft saved.", { exact: true }).waitFor();
      page.once("dialog", dialog => dialog.accept());
      await page.getByRole("button", { name: "Submit to Meta", exact: true }).click();
      await page.getByText("Template submitted.", { exact: true }).waitFor();
      await page.getByRole("link", { name: "Team", exact: true }).click();
      await page.getByText("test-owner · owner").waitFor();
      await audit(page);
      await page.getByLabel("Invite NDC username").fill("local-user");
      await page.getByRole("button", { name: "Create invitation" }).click();
      await page.getByText("a".repeat(43), { exact: true }).waitFor();
      await page.getByText("Accept an invitation", { exact: true }).click();
      await page.getByLabel("Invitation code", { exact: true }).fill("a".repeat(43));
      await page.getByRole("button", { name: "Accept invitation", exact: true }).click();
      await page.getByText("Invitation accepted.", { exact: true }).waitFor();
      await page.getByRole("link", { name: "WhatsApp setup", exact: true }).click();
      await page.getByRole("button", { name: "Connect WhatsApp account" }).click();
      const linking = page.waitForResponse(response => response.url().includes("/whatsapp/link"));
      await page.getByRole("button", { name: "Continue with Meta" }).click();
      assert.equal((await linking).status(), 200);
      await audit(page);
      await page.getByRole("link", { name: "Campaigns", exact: true }).click();
      await page.getByLabel("Campaign name", { exact: true }).fill("Test campaign");
      await page.getByLabel("Approved template", { exact: true }).selectOption("123456");
      await page.getByLabel("Recipients with consent", { exact: true }).selectOption("test-contact");
      await page.getByRole("button", { name: "Estimate campaign", exact: true }).click();
      await page.getByText("1 contacts · Estimated ₹0.35.", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Save campaign draft", exact: true }).click();
      await page.getByText("Draft saved. 1 contacts · Estimated ₹0.35.", { exact: true }).waitFor();
      await audit(page);
      await page.getByRole("button", { name: "New organization" }).click();
      assert.equal(await page.getByLabel("Business name").evaluate(input => input === document.activeElement), true);
      assert.equal(await fits(), true);
      assert.deepEqual(errors, []);
      console.log(`Chromium smoke passed at ${width}px (intercepted Connect API)`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
