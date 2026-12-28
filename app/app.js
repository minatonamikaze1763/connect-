import { api, session } from "../services/api-client.js";

import { mountContacts } from "./modules/contacts/contacts.js";

import { mountInbox } from "./modules/inbox/inbox.js";

import { mountTemplates } from "./modules/templates/templates.js";

import { mountTeam } from "./modules/team/team.js";

import { mountWhatsApp } from "./modules/whatsapp/setup.js";

import { mountTemplateDrafts } from "./modules/templates/drafts.js";

import { mountCampaigns } from "./modules/campaigns/drafts.js";

const campaigns = mountCampaigns(document.querySelector("#campaign-workspace"));
const campaignsLink = document.querySelector("#campaigns-link");
const templateDrafts = mountTemplateDrafts(document.querySelector("#template-drafts-workspace"));
const whatsapp = mountWhatsApp(document.querySelector("#whatsapp-workspace"));
const whatsappLink = document.querySelector("#whatsapp-link");
const team = mountTeam(document.querySelector("#team-workspace"));
const teamLink = document.querySelector("#team-link");
const templates = mountTemplates(document.querySelector("#templates-workspace"));
const templatesLink = document.querySelector("#templates-link");
const inbox = mountInbox(document.querySelector("#inbox-workspace"));
const inboxLink = document.querySelector("#inbox-link");
const contacts = mountContacts(document.querySelector("#contact-workspace"));
const workspaceNav = document.querySelector("#workspace-nav");
const contactsLink = document.querySelector("#contacts-link");
let activeOrganization;

function routeWorkspace() {
  if (activeOrganization && !contactsLink.hidden && location.hash === "#contacts") contacts.show(activeOrganization);
  else contacts.hide();
  if (activeOrganization && !inboxLink.hidden && location.hash === "#inbox") inbox.show(activeOrganization);
  else inbox.hide();
  if (activeOrganization && !templatesLink.hidden && location.hash === "#templates") templates.show(activeOrganization);
  else templates.hide();
  if (activeOrganization && ["owner", "administrator"].includes(activeOrganization.role) && location.hash === "#templates") {
    templateDrafts.show(activeOrganization);
  } else templateDrafts.hide();
  if (activeOrganization && !teamLink.hidden && location.hash === "#team") team.show(activeOrganization);
  else team.hide();
  if (activeOrganization && !whatsappLink.hidden && location.hash === "#whatsapp") whatsapp.show(activeOrganization);
  else whatsapp.hide();
  if (activeOrganization && !campaignsLink.hidden && location.hash === "#campaigns") campaigns.show(activeOrganization);
  else campaigns.hide();
}

window.addEventListener("hashchange", routeWorkspace);

const picker = document.querySelector("#organization");
const form = document.querySelector("#business");
const status = document.querySelector("#status");
const create = document.querySelector("#create");
const details = document.querySelector("#details");
const messageMetricsSection = document.querySelector("#message-metrics");
const contactMetricsSection = document.querySelector("#contact-metrics");
import { mountRecharge } from "./modules/wallet/recharge.js";

const recharge = mountRecharge(document.querySelector("#recharge-workspace"),
  () => activeOrganization && loadWallet(activeOrganization.id, viewRequest));
const wallet = document.querySelector("#wallet");
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const walletHistory = document.querySelector("#wallet-history");
const walletHistoryStatus = document.querySelector("#wallet-history-status");
const olderTransactions = document.querySelector("#wallet-older");
const transactionList = walletHistory.querySelector("ol");
let walletCursor;

async function loadTransactions(cursor) {
  const organization = activeOrganization;
  if (!organization) return;
  olderTransactions.disabled = true;
  const params = new URLSearchParams({ organizationId: organization.id, ...cursor });
  try {
    const { items, next } = await api(`/wallet/transactions?${params}`);
    if (organization !== activeOrganization || !walletHistory.open) return;
    if (!cursor) transactionList.replaceChildren();
    for (const entry of items) {
      const row = document.createElement("li");
      row.textContent = `${new Date(entry.created_at).toLocaleString()} · ${entry.kind} · ${money.format(entry.amount_paise / 100)} · ${entry.reference}`;
      transactionList.append(row);
    }
    walletCursor = next;
    olderTransactions.hidden = !next;
    walletHistoryStatus.textContent = transactionList.childElementCount ? "" : "No wallet transactions yet.";
  } catch (error) {
    if (organization === activeOrganization) walletHistoryStatus.textContent = error.message;
  } finally {
    olderTransactions.disabled = false;
  }
}

function clearWalletHistory() {
  walletHistory.open = false;
  walletCursor = null;
  transactionList.replaceChildren();
  olderTransactions.hidden = true;
  walletHistoryStatus.textContent = "";
}

walletHistory.addEventListener("toggle", () => {
  if (walletHistory.open) {
    walletHistoryStatus.textContent = "Loading transactions…";
    loadTransactions();
  }
});
olderTransactions.addEventListener("click", () => {
  if (walletCursor) loadTransactions(walletCursor);
});

let activeId;
let viewRequest = 0;

function showNewOrganization() {
  viewRequest += 1;
  activeId = undefined;
  activeOrganization = undefined;
  workspaceNav.hidden = true;
  contacts.hide();
  inbox.hide();
  templates.hide();
  templateDrafts.hide();
  team.hide();
  whatsapp.hide();
  campaigns.hide();
  picker.value = "";
  form.reset();
  form.hidden = false;
  details.hidden = true;
  contactMetricsSection.hidden = true;
  messageMetricsSection.hidden = true;
  wallet.hidden = true;
  clearWalletHistory();
  recharge.hide();
  document.querySelector("#workspace-heading").textContent = "Create an organization";
}

async function loadDashboard(id) {
  if (!id) return showNewOrganization();
  const request = ++viewRequest;
  activeOrganization = undefined;
  workspaceNav.hidden = true;
  contacts.hide();
  inbox.hide();
  templates.hide();
  templateDrafts.hide();
  team.hide();
  whatsapp.hide();
  campaigns.hide();
  status.textContent = "Loading organization…";
  form.hidden = true;
  details.hidden = true;
  contactMetricsSection.hidden = true;
  messageMetricsSection.hidden = true;
  wallet.hidden = true;
  clearWalletHistory();
  recharge.hide();
  try {
    const { organization, contactMetrics, messageMetrics } = await api(`/dashboard?organizationId=${encodeURIComponent(id)}`);
    if (request !== viewRequest) return;
    if (contactMetrics) {
      for (const field of ["total", "consented", "optedOut"]) {
        document.querySelector(`#contact-metric-${field}`).textContent = contactMetrics[field];
      }
      contactMetricsSection.hidden = false;
    }
    if (messageMetrics) {
      for (const field of ["received", "submitted", "delivered", "read", "failed", "uncertain"]) {
        document.querySelector(`#message-metric-${field}`).textContent = messageMetrics[field];
      }
      messageMetricsSection.hidden = false;
    }
    activeId = organization.id;
    activeOrganization = organization;
    workspaceNav.hidden = false;
    contactsLink.hidden = ["accountant", "agent"].includes(organization.role);
    inboxLink.hidden = !["owner", "administrator", "manager"].includes(organization.role);
    templatesLink.hidden = !["owner", "administrator", "manager", "marketing"].includes(organization.role);
    teamLink.hidden = !["owner", "administrator"].includes(organization.role);
    whatsappLink.hidden = !["owner", "administrator"].includes(organization.role);
    campaignsLink.hidden = !["owner", "administrator", "manager", "marketing"].includes(organization.role);
    routeWorkspace();
    document.querySelector("#workspace-heading").textContent = organization.name;
    document.querySelector("#role").textContent = organization.role;
    document.querySelector("#state").textContent = organization.status;
    for (const name of ["name", "address", "gstin"]) form.elements.namedItem(name).value = organization[name] ?? "";
    form.hidden = !["owner", "administrator"].includes(organization.role);
    details.hidden = false;
    status.textContent = "";
    if (["owner", "administrator", "accountant"].includes(organization.role)) {
      recharge.show(organization);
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

const inviteAcceptance = document.querySelector("#accept-invite");
inviteAcceptance.addEventListener("submit", async event => {
  event.preventDefault();
  const button = inviteAcceptance.querySelector("button");
  const message = inviteAcceptance.querySelector('[role="status"]');
  button.disabled = true;
  try {
    const result = await api("/team/accept", {
      method: "POST", data: { token: inviteAcceptance.elements.namedItem("token").value.trim() }
    });
    inviteAcceptance.reset();
    await loadOrganizations(result.organizationId);
    message.textContent = "Invitation accepted.";
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
