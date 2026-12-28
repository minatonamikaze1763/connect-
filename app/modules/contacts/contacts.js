import { api } from "../../../services/api-client.js";
import { renderRows } from "../../../components/tables/data-table.js";

import { parseContacts, contactCsv } from "./csv.js";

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
  const transfer = section.querySelector("#contact-transfer");
  const importForm = section.querySelector("#contact-import");
  const transferStatus = section.querySelector("#contact-transfer-status");
  const fileInput = importForm.elements.namedItem("file");
  const confirmImport = section.querySelector("#contact-import-confirm");
  let reviewed;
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
    transfer.hidden = !writable;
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

  function clearPreview() {
    reviewed = undefined;
    confirmImport.disabled = true;
    transferStatus.textContent = "";
  }

  fileInput.addEventListener("change", clearPreview);
  importForm.addEventListener("submit", async event => {
    event.preventDefault();
    clearPreview();
    const org = organization;
    const file = fileInput.files[0];
    try {
      if (!file || file.size > 128 * 1024) throw new Error("Choose a CSV file up to 128 KB.");
      const rows = parseContacts(await file.text());
      if (org !== organization || file !== fileInput.files[0]) return;
      const result = await api(endpoint("import"), { method: "POST", data: { rows, preview: true } });
      if (org !== organization || file !== fileInput.files[0]) return;
      if (result.errors.length) throw new Error(`Invalid contact rows: ${result.errors.join(", ")}.`);
      transferStatus.textContent = `${result.eligible} ready to import. ${result.skipped} duplicates will be skipped.`;
      reviewed = rows;
      confirmImport.disabled = !result.eligible;
    } catch (error) {
      if (org === organization) transferStatus.textContent = error.message;
    }
  });
  confirmImport.addEventListener("click", async () => {
    const rows = reviewed;
    if (!rows) return;
    clearPreview();
    const org = organization;
    try {
      const result = await api(endpoint("import"), { method: "POST", data: { rows, preview: false } });
      if (org !== organization) return;
      transferStatus.textContent = `${result.imported} imported. ${result.skipped} skipped.`;
      page = 1;
      await load();
    } catch (error) {
      if (org === organization) transferStatus.textContent = error.message;
    }
  });
  section.querySelector("#contact-export").addEventListener("click", async event => {
    const button = event.currentTarget;
    const org = organization;
    button.disabled = true;
    let after = "";
    const rows = [];
    try {
      do {
        const result = await api(`${endpoint("export")}&after=${encodeURIComponent(after)}`);
        if (org !== organization) return;
        rows.push(...result.items);
        after = result.next;
      } while (after);
      const url = URL.createObjectURL(new Blob([contactCsv(rows)], { type: "text/csv" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "ndc-connect-contacts.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      transferStatus.textContent = `Exported ${rows.length} contacts.`;
    } catch (error) {
      if (org === organization) transferStatus.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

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
        importForm.reset();
        clearPreview();
        resetForm();
        page = 1;
      }
      organization = active;
      section.hidden = false;
      return load();
    },
    hide() {
      latest += 1;
      importForm.reset();
      clearPreview();
      organization = undefined;
      results.replaceChildren();
      resetForm();
      section.hidden = true;
    }
  };
}
