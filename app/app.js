import { api, session } from "../services/api-client.js";

import { mountContacts } from "./modules/contacts/contacts.js";

const contacts = mountContacts(document.querySelector("#contact-workspace"));
const workspaceNav = document.querySelector("#workspace-nav");
const contactsLink = document.querySelector("#contacts-link");
let activeOrganization;

function routeWorkspace() {
  if (!activeOrganization || contactsLink.hidden || location.hash !== "#contacts") {
    contacts.hide();
    return;
  }
  contacts.show(activeOrganization);
}

window.addEventListener("hashchange", routeWorkspace);

const picker = document.querySelector("#organization");
const form = document.querySelector("#business");
const status = document.querySelector("#status");
const create = document.querySelector("#create");
const details = document.querySelector("#details");
const contactMetricsSection = document.querySelector("#contact-metrics");
const wallet = document.querySelector("#wallet");
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
let activeId;
let viewRequest = 0;

function showNewOrganization() {
  viewRequest += 1;
  activeId = undefined;
  activeOrganization = undefined;
  workspaceNav.hidden = true;
  contacts.hide();
  picker.value = "";
  form.reset();
  form.hidden = false;
  details.hidden = true;
  contactMetricsSection.hidden = true;
  wallet.hidden = true;
  document.querySelector("#workspace-heading").textContent = "Create an organization";
}

async function loadDashboard(id) {
  if (!id) return showNewOrganization();
  const request = ++viewRequest;
  activeOrganization = undefined;
  workspaceNav.hidden = true;
  contacts.hide();
  status.textContent = "Loading organization…";
  form.hidden = true;
  details.hidden = true;
  contactMetricsSection.hidden = true;
  wallet.hidden = true;
  try {
    const { organization, contactMetrics } = await api(`/dashboard?organizationId=${encodeURIComponent(id)}`);
    if (request !== viewRequest) return;
    if (contactMetrics) {
      for (const field of ["total", "consented", "optedOut"]) {
        document.querySelector(`#contact-metric-${field}`).textContent = contactMetrics[field];
      }
      contactMetricsSection.hidden = false;
    }
    activeId = organization.id;
    activeOrganization = organization;
    workspaceNav.hidden = false;
    contactsLink.hidden = ["accountant", "agent"].includes(organization.role);
    routeWorkspace();
    document.querySelector("#workspace-heading").textContent = organization.name;
    document.querySelector("#role").textContent = organization.role;
    document.querySelector("#state").textContent = organization.status;
    for (const name of ["name", "address", "gstin"]) form.elements.namedItem(name).value = organization[name] ?? "";
    form.hidden = !["owner", "administrator"].includes(organization.role);
    details.hidden = false;
    status.textContent = "";
    if (["owner", "administrator", "accountant"].includes(organization.role)) {
      await loadWallet(id, request);
    }
  } catch (error) {
    if (request === viewRequest) status.textContent = error.message;
  }
}

async function loadWallet(id, request) {
  const walletStatus = document.querySelector("#wallet-status");
  for (const field of ["available", "reserved", "total"]) {
    document.querySelector(`#wallet-${field}`).textContent = "—";
  }
  walletStatus.textContent = "Loading balances…";
  wallet.hidden = false;
  try {
    const balances = await api(`/wallet?organizationId=${encodeURIComponent(id)}`);
    if (request !== viewRequest) return;
    for (const field of ["available", "reserved", "total"]) {
      document.querySelector(`#wallet-${field}`).textContent = money.format(balances[`${field}_paise`] / 100);
    }
    walletStatus.textContent = "";
  } catch (error) {
    if (request === viewRequest) walletStatus.textContent = error.message;
  }
}

async function loadOrganizations(preferred) {
  const organizations = await api("/organizations");
  picker.replaceChildren(new Option("Select an organization", ""));
  for (const organization of organizations) {
    const option = new Option(organization.name, organization.id);
    option.disabled = organization.status !== "active";
    picker.add(option);
  }
  picker.value = preferred || organizations.find(org => org.status === "active")?.id || "";
  create.disabled = false;
  picker.disabled = false;
  await loadDashboard(picker.value);
}

picker.addEventListener("change", () => loadDashboard(picker.value));
create.addEventListener("click", () => {
  status.textContent = "";
  showNewOrganization();
  form.elements.namedItem("name").focus();
});
document.querySelector("#logout").addEventListener("click", async () => {
  try {
    await api("/auth/logout", { method: "POST" });
    session(null);
    location.assign("/auth/login.html");
  } catch (error) {
    status.textContent = error.message;
  }
});
form.addEventListener("submit", async event => {
  event.preventDefault();
  const id = activeId;
  const submit = form.querySelector("button");
  for (const control of [submit, create, picker]) control.disabled = true;
  status.textContent = "Saving…";
  try {
    const result = await api(id ? `/organizations/${encodeURIComponent(id)}` : "/organizations", {
      method: id ? "PATCH" : "POST", data: Object.fromEntries(new FormData(form))
    });
    await loadOrganizations(result.id);
  } catch (error) {
    status.textContent = error.message;
  } finally {
    for (const control of [submit, create, picker]) control.disabled = false;
  }
});
if (!session()) location.replace("/auth/login.html");
else loadOrganizations().catch(error => { status.textContent = error.message; });
