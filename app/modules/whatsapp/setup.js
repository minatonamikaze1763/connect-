import { api } from "../../../services/api-client.js";

const sdkUrl = "https://connect.facebook.net/en_US/sdk.js";
let sdkLoad;

function loadSdk() {
  if (!sdkLoad) {
    sdkLoad = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = sdkUrl;
      script.async = true;
      script.onload = () => window.FB ? resolve(window.FB) : reject(new Error("Meta SDK unavailable."));
      script.onerror = () => reject(new Error("Meta SDK could not load."));
      document.head.append(script);
    }).catch(error => {
      sdkLoad = null;
      throw error;
    });
  }
  return sdkLoad;
}

export function mountWhatsApp(section) {
  const status = section.querySelector('[role="status"]');
  const setup = section.querySelector("#whatsapp-prepare");
  const launch = section.querySelector("#whatsapp-launch");
  const accounts = section.querySelector("ul");
  let org, session, fb, pending, version = 0;

  function endpoint(path) {
    return `/whatsapp/${path}?organizationId=${encodeURIComponent(org.id)}`;
  }

  async function load() {
    const request = ++version;
    try {
      const data = await api(endpoint("accounts"));
      if (request !== version) return;
      setup.hidden = !data.signupAvailable;
      accounts.replaceChildren();
      for (const account of data.accounts) {
        const entry = document.createElement("li");
        entry.textContent = `WhatsApp account ${account.id} · ${account.status}`;
        if (account.status === "connected") {
          const disconnect = document.createElement("button");
          disconnect.textContent = "Disconnect account";
          disconnect.addEventListener("click", () => {
            if (confirm("Disconnect this WhatsApp account from the workspace?")) {
              mutate(`accounts/${encodeURIComponent(account.id)}`, "DELETE");
            }
          });
          entry.append(" ", disconnect);
        }
        accounts.append(entry);
      }
      for (const sender of data.senders) {
        const entry = document.createElement("li");
        entry.textContent = `${sender.label} · ${sender.status}`;
        if (sender.status === "active") {
          const disable = document.createElement("button");
          disable.textContent = "Disable sender";
          disable.addEventListener("click", () => mutate(`senders/${encodeURIComponent(sender.id)}`, "DELETE"));
          entry.append(" ", disable);
        } else if (data.signupAvailable && data.accounts.some(account => account.id === sender.waba_id && account.status === "connected")) {
          const form = document.createElement("form");
          const label = document.createElement("label");
          const pin = document.createElement("input");
          pin.type = "password";
          pin.inputMode = "numeric";
          pin.pattern = "[0-9]{6}";
          pin.maxLength = 6;
          pin.required = true;
          label.append("Meta registration PIN ", pin);
          const submit = document.createElement("button");
          submit.textContent = "Register sender";
          form.append(label, submit);
          form.addEventListener("submit", async event => {
            event.preventDefault();
            submit.disabled = true;
            try {
              await mutate(`senders/${encodeURIComponent(sender.id)}/activate`, "POST", { pin: pin.value });
            } finally {
              pin.value = "";
              submit.disabled = false;
            }
          });
          entry.append(form);
        }
        accounts.append(entry);
      }
      status.textContent = accounts.children.length ? "" : "No WhatsApp accounts connected.";
    } catch (error) {
      if (request === version) status.textContent = error.message;
    }
  }

  async function mutate(path, method, data) {
    const active = org;
    try {
      await api(endpoint(path), { method, data, timeoutMs: 30000 });
      if (org === active) await load();
    } catch (error) {
      if (org === active) status.textContent = error.message;
    }
  }

  setup.addEventListener("click", async () => {
    const active = org;
    setup.disabled = true;
    launch.hidden = true;
    pending = null;
    status.textContent = "Preparing Meta signup…";
    try {
      const [config, sdk] = await Promise.all([api(endpoint("signup"), { method: "POST" }), loadSdk()]);
      if (org !== active) return;
      sdk.init({ appId: config.appId, version: config.version, autoLogAppEvents: false, xfbml: false });
      session = config;
      fb = sdk;
      launch.hidden = false;
      status.textContent = "Continue in the Meta signup window.";
    } catch (error) {
      if (org === active) status.textContent = error.message;
    } finally {
      setup.disabled = false;
    }
  });

  async function finish(attempt) {
    if (pending !== attempt || !attempt.code || !attempt.senderId || !attempt.wabaId) return;
    pending = null;
    status.textContent = "Verifying your WhatsApp account…";
    const active = org;
    try {
      await api(endpoint("link"), { method: "POST", timeoutMs: 30000, data: {
        challenge: attempt.challenge, code: attempt.code, wabaId: attempt.wabaId, senderId: attempt.senderId
      } });
      if (org === active) await load();
    } catch (error) {
      if (org === active) status.textContent = error.message;
    }
  }

  launch.addEventListener("click", () => {
    if (!session || !fb) return;
    const attempt = { challenge: session.challenge };
    pending = attempt;
    launch.hidden = true;
    fb.login(response => {
      if (pending !== attempt) return;
      const code = response?.authResponse?.code;
      if (typeof code !== "string" || !code) {
        pending = null;
        status.textContent = "Meta signup did not return an authorization code.";
        return;
      }
      attempt.code = code;
      finish(attempt);
    }, { config_id: session.configId, response_type: "code", override_default_response_type: true,
      extras: { setup: {}, sessionInfoVersion: "3" } });
  });

  window.addEventListener("message", event => {
    if (!pending || !["https://www.facebook.com","https://web.facebook.com"].includes(event.origin)) return;
    let result;
    try { result = typeof event.data === "string" ? JSON.parse(event.data) : event.data; }
    catch { return; }
    if (result?.type !== "WA_EMBEDDED_SIGNUP") return;
    if (result.event === "FINISH") {
      pending.wabaId = result.data?.waba_id;
      pending.senderId = result.data?.phone_number_id;
      if (!pending.wabaId || !pending.senderId) {
        pending = null;
        status.textContent = "Complete signup with a WhatsApp phone number.";
        return;
      }
      finish(pending);
    } else if (result.event === "CANCEL" || result.event === "ERROR") {
      pending = null;
      status.textContent = "Meta signup was not completed.";
    }
  });

  return {
    show(active) {
      if (org === active) return;
      org = active;
      section.hidden = false;
      load();
    },
    hide() {
      version++;
      org = null;
      pending = null;
      session = null;
      setup.hidden = true;
      launch.hidden = true;
      section.hidden = true;
    }
  };
}
