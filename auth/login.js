import { api, session } from "../services/api-client.js";

const form = document.querySelector("form");
const status = document.querySelector('[role="status"]');
form.addEventListener("submit", async event => {
  event.preventDefault();
  const submit = form.querySelector("button");
  submit.disabled = true;
  status.textContent = "Signing in…";
  try {
    const { token } = await api("/auth/login", {
      method: "POST", data: Object.fromEntries(new FormData(form))
    });
    session(token);
    location.assign("/app/");
  } catch (error) {
    status.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});
