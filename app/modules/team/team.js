import { api } from "../../../services/api-client.js";

const roleList = ["administrator", "manager", "agent", "marketing", "accountant", "viewer"];

export function mountTeam(section) {
  const invite = section.querySelector("form");
  const status = section.querySelector('[role="status"]');
  const code = section.querySelector("output");
  const members = section.querySelector("ul");
  let org, version = 0;

  function url(path) {
    return `${path}?organizationId=${encodeURIComponent(org.id)}`;
  }

  async function change(member, method, data) {
    const organization = org;
    try {
      await api(url(`/team/${encodeURIComponent(member.id)}`), { method, data });
      if (org === organization) await load();
    } catch (error) {
      if (org === organization) status.textContent = error.message;
    }
  }

  async function load() {
    const request = ++version;
    try {
      const entries = await api(url("/team"));
      if (request !== version) return;
      members.replaceChildren();
      for (const member of entries) {
        const row = document.createElement("li");
        const name = document.createElement("strong");
        name.textContent = `${member.username} · ${member.role}`;
        row.append(name);
        if (!member.self && member.role !== "owner" && (org.role === "owner" || member.role !== "administrator")) {
          const role = document.createElement("select");
          role.setAttribute("aria-label", `Role for ${member.username}`);
          fillRoles(role);
          role.value = member.role;
          const apply = document.createElement("button");
          apply.textContent = "Save role";
          apply.addEventListener("click", () => change(member, "PATCH", { role: role.value }));
          const remove = document.createElement("button");
          remove.textContent = "Remove";
          remove.addEventListener("click", () => {
            if (confirm(`Remove ${member.username} from this organization?`)) change(member, "DELETE");
          });
          row.append(role, apply, remove);
        }
        members.append(row);
      }
      status.textContent = "";
    } catch (error) {
      if (request === version) status.textContent = error.message;
    }
  }

  function fillRoles(select) {
    select.replaceChildren(...roleList
      .filter(role => role !== "administrator" || org.role === "owner")
      .map(role => new Option(role, role)));
  }

  invite.addEventListener("submit", async event => {
    event.preventDefault();
    const organization = org;
    const button = invite.querySelector("button");
    button.disabled = true;
    code.textContent = "";
    try {
      const result = await api(url("/team/invitations"), {
        method: "POST", data: Object.fromEntries(new FormData(invite))
      });
      if (org !== organization) return;
      code.textContent = result.token;
      code.hidden = false;
      status.textContent = `Share this code privately with the invited account. It expires ${new Date(result.expiresAt).toLocaleString()}.`;
    } catch (error) {
      if (org === organization) status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  return {
    show(active) {
      if (org === active) return;
      org = active;
      section.hidden = false;
      fillRoles(invite.elements.namedItem("role"));
      load();
    },
    hide() {
      version += 1;
      org = undefined;
      invite.reset();
      code.textContent = "";
      code.hidden = true;
      status.textContent = "";
      members.replaceChildren();
      section.hidden = true;
    }
  };
}
