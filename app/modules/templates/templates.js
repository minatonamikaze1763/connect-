import { api } from "../../../services/api-client.js";

export function mountTemplates(section) {
  const sender = section.querySelector("select");
  const status = section.querySelector('[role="status"]');
  const list = section.querySelector("ul");
  const sync = section.querySelector("#template-sync");
  const nextPage = section.querySelector("#template-next");
  const previous = section.querySelector("#template-previous");
  let org, cursor, version = 0, page = 1;

  function url(path, extra = {}) {
    return `${path}?${new URLSearchParams({ organizationId: org, ...extra })}`;
  }

  async function load() {
    const request = ++version;
    try {
      const result = await api(url("/templates", { senderId: sender.value, page }));
      if (request !== version) return;
      sender.replaceChildren(...result.senders.map(item => new Option(item.label, item.id)));
      sender.value = result.senderId || "";
      sync.hidden = !result.canSync;
      sync.textContent = cursor ? "Synchronize next Meta page" : "Synchronize templates";
      previous.disabled = page <= 1;
      nextPage.disabled = !result.hasMore;
      list.replaceChildren();
      for (const template of result.items) {
        const row = document.createElement("li");
        const summary = document.createElement("strong");
        summary.textContent = `${template.name} · ${template.language} · ${template.category} · ${template.status}`;
        row.append(summary);
        for (const part of template.components) {
          if (typeof part?.text !== "string") continue;
          const text = document.createElement("p");
          text.textContent = part.text;
          row.append(text);
        }
        list.append(row);
      }
      status.textContent = result.items.length ? `Page ${page}` : "No synced templates for this sender.";
    } catch (error) {
      if (request === version) status.textContent = error.message;
    }
  }

  sender.addEventListener("change", () => { cursor = null; page = 1; load(); });
  previous.addEventListener("click", () => { page -= 1; load(); });
  nextPage.addEventListener("click", () => { page += 1; load(); });
  sync.addEventListener("click", async () => {
    const organization = org;
    const senderId = sender.value;
    sync.disabled = true;
    sender.disabled = true;
    status.textContent = "Synchronizing templates…";
    try {
      const result = await api(url("/templates/sync"), { method: "POST", data: { senderId, cursor }, timeoutMs: 30000 });
      if (org !== organization) return;
      cursor = result.next;
      await load();
      if (org === organization) status.textContent = `Synchronized ${result.synced} templates.`;
    } catch (error) {
      if (org === organization) status.textContent = error.message;
    } finally {
      sync.disabled = false;
      sender.disabled = false;
    }
  });

  return {
    show(active) {
      if (org === active.id) return;
      org = active.id;
      section.hidden = false;
      load();
    },
    hide() {
      version += 1;
      org = undefined;
      cursor = null;
      page = 1;
      sender.replaceChildren();
      list.replaceChildren();
      sync.hidden = true;
      section.hidden = true;
    }
  };
}
