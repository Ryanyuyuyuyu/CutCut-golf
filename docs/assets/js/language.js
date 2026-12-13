(function () {
  "use strict";

  var root = document.documentElement;
  var choice = new URLSearchParams(location.search).get("lang");
  var saved;
  try { saved = localStorage.getItem("cutcut-lang"); } catch (e) {}
  function valid(value) { return value === "zh" || value === "en"; }
  var current = valid(choice) ? choice : valid(saved) ? saved :
    (/^zh/i.test(navigator.language) ? "zh" : "en");

  // Apply before first paint, including direct links to support or privacy.
  function setLanguage() {
    root.setAttribute("data-lang", current);
    root.lang = current === "zh" ? "zh-CN" : "en";
  }
  root.classList.add("js");
  setLanguage();

  function localizePage() {
    var title = document.querySelector("title[data-en][data-zh]");
    if (title) document.title = title.getAttribute("data-" + current);
    document.querySelectorAll("[data-aria-zh][data-aria-en]").forEach(function (el) {
      el.setAttribute("aria-label", el.getAttribute("data-aria-" + current));
    });
    document.querySelectorAll("a[data-site-link]").forEach(function (link) {
      var url = new URL(link.href);
      url.searchParams.set("lang", current);
      link.href = url.href;
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    localizePage();
    document.getElementById("langToggle").addEventListener("click", function () {
      current = current === "zh" ? "en" : "zh";
      setLanguage();
      localizePage();
      try { localStorage.setItem("cutcut-lang", current); } catch (e) {}
      var url = new URL(location.href);
      url.searchParams.set("lang", current);
      history.replaceState(history.state, "", url.href);
      window.dispatchEvent(new Event("cutcut-language"));
    });
  });
})();
