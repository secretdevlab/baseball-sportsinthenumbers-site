(function () {
  var grid = document.querySelector("[data-video-grid]");
  var filters = document.querySelector("[data-filters]");
  if (grid && filters) {
    var cards = Array.prototype.slice.call(grid.querySelectorAll("[data-type]"));
    var empty = document.querySelector("[data-empty]");
    filters.addEventListener("click", function (event) {
      var button = event.target.closest("[data-filter]");
      if (!button || !filters.contains(button)) return;
      var filter = button.getAttribute("data-filter");
      var pressed = filters.querySelectorAll("[data-filter]");
      for (var i = 0; i < pressed.length; i++) {
        pressed[i].setAttribute("aria-pressed", pressed[i] === button ? "true" : "false");
      }
      var shown = 0;
      for (var c = 0; c < cards.length; c++) {
        var match = filter === "all" || cards[c].getAttribute("data-type") === filter;
        cards[c].hidden = !match;
        if (match) shown += 1;
      }
      if (empty) empty.hidden = shown !== 0;
    });
  }

  var subscribeLinks = document.querySelectorAll("[data-gtag-event]");
  for (var s = 0; s < subscribeLinks.length; s++) {
    subscribeLinks[s].addEventListener("click", function () {
      var name = this.getAttribute("data-gtag-event");
      if (name === "subscribe_click" && typeof window.gtag === "function") {
        window.gtag("event", "subscribe_click");
      }
    });
  }

  var iframe = document.querySelector("iframe[data-youtube]");
  var chapters = document.querySelectorAll("[data-start]");
  for (var k = 0; k < chapters.length; k++) {
    chapters[k].addEventListener("click", function (event) {
      if (!iframe) return;
      event.preventDefault();
      var id = iframe.getAttribute("data-youtube");
      var start = this.getAttribute("data-start");
      iframe.src =
        "https://www.youtube-nocookie.com/embed/" +
        encodeURIComponent(id) +
        "?start=" +
        encodeURIComponent(start);
      iframe.focus();
    });
  }
})();
