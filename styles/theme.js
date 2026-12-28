const button = document.querySelector("[data-theme-toggle]");
const apply = () => {
  const light = localStorage.getItem("ndc-connect-theme") === "light";
  document.documentElement.dataset.theme = light ? "light" : "dark";
  button?.setAttribute("aria-pressed", String(light));
};
apply();
button?.addEventListener("click", () => {
  localStorage.setItem("ndc-connect-theme",
    document.documentElement.dataset.theme === "light" ? "dark" : "light");
  apply();
});
