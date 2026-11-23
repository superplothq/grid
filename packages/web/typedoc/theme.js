(function () {
  var site = localStorage.getItem("sp-theme");
  localStorage.setItem("tsd-theme", site === "light" || site === "dark" ? site : "os");
  document.documentElement.dataset.theme = localStorage.getItem("tsd-theme");
  document.getElementById("tsd-theme").value = localStorage.getItem("tsd-theme");
  document.addEventListener("change", function (event) {
    if (event.target.id !== "tsd-theme") return;
    if (event.target.value === "os") localStorage.removeItem("sp-theme");
    else localStorage.setItem("sp-theme", event.target.value);
  });
})();
