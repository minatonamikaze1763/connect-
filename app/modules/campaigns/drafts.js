import { api } from "../../../services/api-client.js";

export function mountCampaigns(section) {
  const form = section.querySelector("form");
  const sender = form.elements.namedItem("senderId");
  const template = form.elements.namedItem("templateId");
  const audience = form.elements.namedItem("recipients");
  const status = section.querySelector('[role="status"]');
  const preview = section.querySelector("pre");
  const list = section.querySelector("ul");
  const save = section.querySelector("#campaign-save");
  const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
  let org, version = 0;

  const url = (path, params = {}) => `${path}?${new URLSearchParams({ organizationId: org.id, ...params })}`;

  function resetPreview() {
    save.disabled = true;
    preview.textContent = "";
  }

  async function loadTemplates() {
    const request = ++version;
    resetPreview();
    template.replaceChildren();
    if (!sender.value) return;
    try {
      const result = await api(url("/templates", { senderId: sender.value }));
      if (request !== version) return;
      const options = result.items.filter(item => item.status === "APPROVED").map(item =>
        new Option(`${item.name} · ${item.language}`, item.provider_id));
      template.replaceChildren(...options);
      status.textContent = options.length ? "" : "Synchronize an approved template for this sender first.";
    } catch (error) {
      if (request === version) status.textContent = error.message;
    }
  }

  function renderDrafts(drafts) {
    list.replaceChildren();
    for (const draft of drafts) {
      const row = document.createElement("li");
      row.textContent = `${draft.name} · ${draft.recipient_count} contacts · Estimated ${money.format(draft.estimate_paise / 100)}`;
      list.append(row);
    }
  }

  async function load() {
    const request = ++version;
    try {
      const [setup, contacts] = await Promise.all([api(url("/campaigns/drafts")), api(url("/contacts", { size: 100 }))]);
      if (request !== version) return;
      sender.replaceChildren(...setup.senders.map(item => new Option(item.label, item.id)));
      audience.replaceChildren(...contacts.items.filter(item => item.consent_at && !item.opted_out_at)
        .map(item => new Option(`${item.name} · ${item.phone}`, item.id)));
      renderDrafts(setup.drafts);
      form.hidden = !setup.senders.length;
      if (!setup.senders.length) status.textContent = "Register a WhatsApp sender to draft campaigns.";
      else await loadTemplates();
    } catch (error) {
      if (request === version) status.textContent = error.message;
    }
  }

  async function quote(persist) {
    const active = org;
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    resetPreview();
    try {
      const data = {
        name: form.elements.namedItem("name").value, senderId: sender.value, templateId: template.value,
        recipients: [...audience.selectedOptions].map(option => option.value), save: persist
      };
      const result = await api(url("/campaigns/quote"), { method: "POST", data });
      if (org !== active) return;
      preview.textContent = result.body;
      status.textContent = `${persist ? "Draft saved. " : ""}${result.recipientCount} contacts · Estimated ${money.format(result.estimatePaise / 100)}.`;
      save.disabled = persist;
      if (persist) {
        const setup = await api(url("/campaigns/drafts"));
        if (org === active) renderDrafts(setup.drafts);
      }
    } catch (error) {
      if (org === active) status.textContent = error.message;
    } finally { button.disabled = false; }
  }

  sender.addEventListener("change", loadTemplates);
  form.addEventListener("input", resetPreview);
  form.addEventListener("submit", event => { event.preventDefault(); quote(false); });
  save.addEventListener("click", () => { if (form.reportValidity()) quote(true); });

  return {
    show(active) {
      if (org === active) return;
      org = active;
      section.hidden = false;
      load();
    },
    hide() {
      version++;
      org = undefined;
      section.hidden = true;
      form.hidden = true;
      form.reset();
      resetPreview();
      status.textContent = "";
      list.replaceChildren();
    }
  };
}
