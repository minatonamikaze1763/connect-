import { api } from "../../../services/api-client.js";
import { renderRows } from "../../../components/tables/data-table.js";

export function mountContacts(section) {
  const status = section.querySelector('[role="status"]');
  const results = section.querySelector("tbody");
  const form = section.querySelector("#contact-form");
  const consent = form.querySelector("#contact-consent");
  const search = section.querySelector("#contact-search");
  const previous = section.querySelector("#contacts-previous");
  const next = section.querySelector("#contacts-next");
  const size = section.querySelector("#contacts-size");
  const sort = section.querySelector("#contacts-sort");
  let organization;
  let page = 1;
  let editId;
  let latest = 0;

  function endpoint(id) {
    return `/contacts${id ? "/" + encodeURIComponent(id) : ""}?organizationId=${encodeURIComponent(organization.id)}`;
  }

  function resetForm() {
    form.reset();
    editId = undefined;
    consent.hidden = false;
    consent.disabled = false;
    section.querySelector("#contact-form-heading").textContent = "Add contact";
    form.elements.namedItem("phone").disabled = false;
    form.elements.namedItem("optOut").closest("label").hidden = true;
  }

  function actions(contact) {
    const menu = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "⋯";
    summary.setAttribute("aria-label", `Actions for ${contact.name}`);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => {
      resetForm();
      editId = contact.id;
      consent.hidden = true;
      consent.disabled = true;
      section.querySelector("#contact-form-heading").textContent = "Edit contact";
      form.elements.namedItem("name").value = contact.name;
      const phone = form.elements.namedItem("phone");
      phone.value = contact.phone;
      phone.disabled = true;
      const optOut = form.elements.namedItem("optOut");
      optOut.closest("label").hidden = Boolean(contact.opted_out_at);
      form.elements.namedItem("name").focus();
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    remove.addEventListener("click", async () => {
      if (!confirm(`Remove ${contact.name} from this contact list?`)) return;
      try {
        await api(endpoint(contact.id), { method: "DELETE" });
        page = 1;
        resetForm();
        await load();
      } catch (error) {
        status.textContent = error.message;
      }
    });
    menu.append(summary, edit, remove);
    return menu;
  }

  async function load() {
    const request = ++latest;
    const writable = ["owner", "administrator", "manager", "marketing"].includes(organization.role);
    form.hidden = !writable;
    results.replaceChildren();
    previous.disabled = true;
    next.disabled = true;
    status.textContent = "Loading contacts…";
    const params = new URLSearchParams({
      q: search.elements.namedItem("q").value,
      page, size: size.value, sort: sort.value
    });
    try {
      const response = await api(`${endpoint()}&${params}`);
      if (request !== latest) return;
      const columns = [
        { value: row => row.name },
        { value: row => row.phone },
        { value: row => row.opted_out_at ? "Opted out" : row.consent_at ? "Recorded" : "Unrecorded" }
      ];
      document.querySelector("#contact-actions-heading").hidden = !writable;
      renderRows(results, columns, response.items, writable ? actions : null);
      const pages = Math.max(1, Math.ceil(response.total / response.size));
      status.textContent = `${response.total} contacts · Page ${response.page} of ${pages}`;
      previous.disabled = page <= 1;
      next.disabled = page >= pages;
    } catch (error) {
      if (request === latest) status.textContent = error.message;
    }
  }

  search.addEventListener("submit", event => { event.preventDefault(); page = 1; load(); });
  for (const input of [size, sort]) input.addEventListener("change", () => { page = 1; load(); });
  previous.addEventListener("click", () => { page -= 1; load(); });
  next.addEventListener("click", () => { page += 1; load(); });
  section.querySelector("#contact-reset").addEventListener("click", resetForm);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    const data = { name: fields.name, phone: fields.phone, optOut: fields.optOut };
    if (fields.consentSource || fields.consentAt || fields.consentPurpose) {
      const recorded = new Date(fields.consentAt);
      if (!fields.consentSource?.trim() || !Number.isFinite(recorded.getTime()) || !fields.consentPurpose?.trim()) {
        status.textContent = "Enter the consent source, time and purpose.";
        return;
      }
      data.consent = { source: fields.consentSource, at: recorded.toISOString(), purpose: fields.consentPurpose };
    }
    if (data.optOut) data.optOut = true;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    const organizationId = organization.id;
    try {
      await api(endpoint(editId), { method: editId ? "PATCH" : "POST", data });
      if (organizationId !== organization?.id) return;
      resetForm();
      page = 1;
      await load();
    } catch (error) {
      if (organizationId === organization?.id) status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  return {
    show(active) {
      if (active.id !== organization?.id) {
        search.reset();
        resetForm();
        page = 1;
      }
      organization = active;
      section.hidden = false;
      return load();
    },
    hide() {
      latest += 1;
      organization = undefined;
      results.replaceChildren();
      resetForm();
      section.hidden = true;
    }
  };
}
