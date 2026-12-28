import { api } from "../../../services/api-client.js";

export function mountTemplateDrafts(section) {
  const form = section.querySelector("form");
  const sender = form.elements.namedItem("senderId");
  const preview = section.querySelector("pre");
  const status = section.querySelector('[role="status"]');
  const list = section.querySelector("ul");
  let organization, editing, version = 0;

  function url(path) {
    return `/templates/drafts${path}?organizationId=${encodeURIComponent(organization.id)}`;
  }

  function reset() {
    editing = undefined;
    form.reset();
    sender.disabled = false;
    preview.textContent = "";
  }

  async function load() {
    const request = ++version;
    try {
      const { drafts, senders } = await api(url(""));
      if (request !== version) return;
      const selected = sender.value;
      sender.replaceChildren(...senders.map(item => new Option(item.label, item.id)));
      if (selected && senders.some(item => item.id === selected)) sender.value = selected;
      form.hidden = !senders.length;
      list.replaceChildren();
      for (const draft of drafts) {
        const row = document.createElement("li");
        row.textContent = `${draft.name} · ${draft.language} · revision ${draft.revision} · ${draft.approval ?? draft.state}`;
        if (["draft", "rejected"].includes(draft.state)) {
          const edit = document.createElement("button");
          edit.type = "button";
          edit.textContent = "Edit draft";
          edit.addEventListener("click", () => {
            editing = draft;
            for (const field of ["name","language","category","body"]) form.elements.namedItem(field).value = draft[field];
            sender.value = draft.sender_id;
            sender.disabled = true;
            preview.textContent = draft.body;
            form.elements.namedItem("name").focus();
          });
          row.append(" ", edit);
        }
        if (draft.state === "draft") {
          const submit = document.createElement("button");
          submit.type = "button";
          submit.textContent = "Submit to Meta";
          submit.addEventListener("click", async () => {
            if (!confirm(`Submit ${draft.name} revision ${draft.revision} to Meta?`)) return;
            const active = organization;
            submit.disabled = true;
            try {
              const result = await api(url(`/${encodeURIComponent(draft.id)}/submit`),
                { method: "POST", data: { revision: draft.revision } });
              if (organization === active) {
                if (editing?.id === draft.id) reset();
                status.textContent = result.state === "uncertain" ? "Meta submission is unconfirmed. Review the Meta account before trying again."
                  : `Template ${result.state}.`;
                await load();
              }
            } catch (error) {
              if (organization === active) status.textContent = error.message;
            } finally {
              submit.disabled = false;
            }
          });
          row.append(" ", submit);
        }
        list.append(row);
      }
    } catch (error) {
      if (request === version) status.textContent = error.message;
    }
  }

  form.elements.namedItem("body").addEventListener("input", event => { preview.textContent = event.target.value; });
  section.querySelector("#draft-clear").addEventListener("click", reset);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const active = organization;
    const selected = editing;
    const data = Object.fromEntries(new FormData(form));
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      if (selected) await api(url(`/${encodeURIComponent(selected.id)}`), {
        method: "PATCH", data: { ...data, revision: selected.revision }
      });
      else await api(url(""), { method: "POST", data });
      if (organization === active) {
        reset();
        status.textContent = "Draft saved.";
        await load();
      }
    } catch (error) {
      if (organization === active) status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  return {
    show(active) {
      if (organization === active) return;
      organization = active;
      section.hidden = false;
      load();
    },
    hide() {
      ++version;
      organization = undefined;
      section.hidden = true;
      reset();
      list.replaceChildren();
      form.hidden = true;
      status.textContent = "";
    }
  };
}
