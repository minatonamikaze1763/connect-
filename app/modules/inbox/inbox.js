import { api } from "../../../services/api-client.js";

export function mountInbox(section) {
  const threads = section.querySelector("select");
  const history = section.querySelector("ol");
  const status = section.querySelector('[role="status"]');
  const form = section.querySelector("form");
  const body = form.elements.namedItem("body");
  const submit = form.querySelector("button");
  const older = section.querySelector("#inbox-older");
  let org, interval, draft, oldest, currentThread;
  let listVersion = 0;
  let threadVersion = 0;
  let expanded = false;

  function query(path, id, extra = {}) {
    return `${path}?${new URLSearchParams({ organizationId: id, ...extra })}`;
  }

  function render(messages, prepend = false) {
    const fragment = document.createDocumentFragment();
    for (const item of messages) {
      const row = document.createElement("li");
      const metadata = document.createElement("small");
      metadata.textContent = `${item.direction === "inbound" ? "Customer" : item.status} · ${new Date(item.created_at).toLocaleString()}`;
      const text = document.createElement("p");
      text.textContent = item.body;
      row.append(metadata, text);
      fragment.append(row);
    }
    if (prepend) history.prepend(fragment);
    else history.replaceChildren(fragment);
  }

  async function loadThread(prepend = false) {
    if (!org || !currentThread) return;
    const key = ++threadVersion;
    const [senderId, phone] = currentThread.split(":");
    const params = { senderId, phone };
    if (prepend && oldest) Object.assign(params, { before: oldest.created_at, beforeId: oldest.id });
    try {
      const result = await api(query("/inbox", org, params));
      if (key !== threadVersion) return;
      form.hidden = !result.canSend;
      oldest = result.messages[0] || oldest;
      older.hidden = !result.hasMore;
      render(result.messages, prepend);
      if (prepend) expanded = true;
    } catch (error) {
      if (key === threadVersion) status.textContent = error.message;
    }
  }

  async function refresh() {
    if (!org || document.hidden) return;
    const version = ++listVersion;
    try {
      const result = await api(query("/inbox", org));
      if (version !== listVersion) return;
      threads.replaceChildren(new Option("Choose a conversation", ""));
      for (const thread of result.threads) {
        threads.add(new Option(`${thread.phone} · ${thread.label}`, `${thread.sender_id}:${thread.phone}`));
      }
      threads.value = currentThread || "";
      if (!currentThread) status.textContent = result.threads.length ? "Select a conversation to read messages." : "No text conversations yet.";
      else if (!expanded && !draft) await loadThread();
    } catch (error) {
      if (version === listVersion) status.textContent = error.message;
    }
  }

  threads.addEventListener("change", () => {
    threadVersion += 1;
    currentThread = threads.value;
    draft = undefined;
    oldest = undefined;
    expanded = false;
    form.reset();
    form.hidden = true;
    older.hidden = true;
    history.replaceChildren();
    status.textContent = "";
    if (currentThread) loadThread();
  });
  older.addEventListener("click", () => loadThread(true));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!currentThread || !body.value.trim()) return;
    const [senderId, phone] = currentThread.split(":");
    if (draft && draft.body !== body.value) {
      status.textContent = "Restore the original reply before checking its submission status.";
      return;
    }
    draft ||= { senderId, phone, body: body.value, requestKey: crypto.randomUUID() };
    const pending = draft;
    const destination = org;
    submit.disabled = true;
    body.readOnly = true;
    threads.disabled = true;
    try {
      const result = await api(query("/inbox/reply", destination), { method: "POST", data: pending });
      if (draft !== pending) return;
      status.textContent = ["sending", "uncertain"].includes(result.status)
        ? "Delivery is unconfirmed. Check the conversation before sending again."
         : result.status === "failed" ? "WhatsApp rejected this reply." : result.status === "queued" ? "Reply queued." : "Reply submitted.";
      form.reset();
      draft = undefined;
      expanded = false;
      await loadThread();
    } catch (error) {
      if (draft === pending) status.textContent = error.message;
    } finally {
      submit.disabled = false;
      body.readOnly = false;
      threads.disabled = false;
    }
  });

  return {
    show(active) {
      if (org === active.id) return;
      org = active.id;
      section.hidden = false;
      refresh();
      interval = setInterval(refresh, 12000);
    },
    hide() {
      clearInterval(interval);
      listVersion += 1;
      threadVersion += 1;
      org = undefined;
      currentThread = undefined;
      draft = undefined;
      oldest = undefined;
      expanded = false;
      form.reset();
      form.hidden = true;
      older.hidden = true;
      history.replaceChildren();
      status.textContent = "";
      section.hidden = true;
    }
  };
}
