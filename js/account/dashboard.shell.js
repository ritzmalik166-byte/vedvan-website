/* Dashboard shell: collapsible sidebar, notification bell, account menu and the
   app-style bottom navigation used on phones and tablets (< 1024px).
   The sidebar #nav stays the single source of truth: the bottom bar mirrors its
   visible links, badges and active state through a MutationObserver. */
(function () {
  var $ = function (id) {
    return document.getElementById(id);
  };
  var app = $("app");
  var nav = $("nav");
  if (!app || !nav) return;

  var COLLAPSE_KEY = "vedvan:sideCollapsed";
  var BAR_SLOTS = 4; // links shown in the bottom bar before "More"

  /* ---------------- sidebar collapse (desktop) ---------------- */
  var toggle = $("side-toggle");
  function setCollapsed(on, save) {
    app.classList.toggle("is-collapsed", on);
    toggle.setAttribute("aria-expanded", String(!on));
    var label = on ? "Expand sidebar" : "Collapse sidebar";
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
    if (save) {
      try {
        localStorage.setItem(COLLAPSE_KEY, on ? "1" : "0");
      } catch (e) {
        /* private mode */
      }
    }
  }
  var saved = null;
  try {
    saved = localStorage.getItem(COLLAPSE_KEY);
  } catch (e) {
    /* ignore */
  }
  setCollapsed(saved === "1", false);
  toggle.addEventListener("click", function () {
    setCollapsed(!app.classList.contains("is-collapsed"), true);
  });
  // Charts size themselves from their container: redraw once the width animation ends.
  app.addEventListener("transitionend", function (e) {
    if (e.target === app && e.propertyName === "grid-template-columns") window.dispatchEvent(new Event("resize"));
  });

  /* ---------------- popovers (bell + account) ---------------- */
  var pops = [];
  function popover(btnId, panelId, onOpen) {
    var btn = $(btnId);
    var panel = $(panelId);
    var p = {
      open: function () {
        closeAll(p);
        panel.hidden = false;
        btn.setAttribute("aria-expanded", "true");
        if (onOpen) onOpen();
      },
      close: function () {
        panel.hidden = true;
        btn.setAttribute("aria-expanded", "false");
      },
      contains: function (el) {
        return btn.contains(el) || panel.contains(el);
      },
      isOpen: function () {
        return !panel.hidden;
      },
    };
    btn.addEventListener("click", function () {
      p.isOpen() ? p.close() : p.open();
    });
    panel.addEventListener("click", function (e) {
      if (e.target.closest("a[href]")) p.close();
    });
    pops.push(p);
    return p;
  }
  function closeAll(except) {
    pops.forEach(function (p) {
      if (p !== except) p.close();
    });
  }
  document.addEventListener("click", function (e) {
    pops.forEach(function (p) {
      if (p.isOpen() && !p.contains(e.target)) p.close();
    });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      closeAll();
      closeSheet();
    }
  });

  popover("me-btn", "me-panel");
  popover("bell-btn", "bell-panel", loadBell);

  /* ---------------- notification bell ---------------- */
  function badgeNum(id) {
    var el = $(id);
    if (!el || el.hidden) return 0;
    return parseInt(el.textContent, 10) || 0;
  }

  function syncBell() {
    var n = badgeNum("nav-unread") + badgeNum("nav-enquiries") + badgeNum("nav-careers");
    var c = $("bell-count");
    c.textContent = n > 99 ? "99+" : n;
    c.hidden = !n;
    $("bell-btn").classList.toggle("has-new", !!n);
    $("bell-btn").setAttribute("aria-label", n ? "Notifications, " + n + " new" : "Notifications");
  }

  function alertRow(href, icon, text, count, tone) {
    return (
      '<a class="bell-alert bell-alert--' + tone + '" href="' + href + '"><i><svg class="ico"><use href="#' + icon + '"/></svg></i>' +
      "<span>" + text + "</span><strong>" + count + "</strong></a>"
    );
  }

  async function loadBell() {
    var D = window.VedvanDash;
    var A = window.VedvanAuth;
    var alerts = [];
    var pending = badgeNum("nav-pending");
    var enq = badgeNum("nav-enquiries");
    var car = badgeNum("nav-careers");
    if (pending) alerts.push(alertRow("#users", "i-clock", "Waiting for approval", pending, "warn"));
    if (enq) alerts.push(alertRow("#enquiries", "i-inbox", "New enquiries", $("nav-enquiries").textContent, "gold"));
    if (car) alerts.push(alertRow("#careers", "i-briefcase", "New job applications", $("nav-careers").textContent, "gold"));
    $("bell-alerts").innerHTML = alerts.join("");

    var list = $("bell-list");
    if (!D || !D.isAdmin()) {
      list.innerHTML = alerts.length ? "" : '<li class="bell-empty">You\'re all caught up.</li>';
      return;
    }
    list.innerHTML = '<li class="bell-empty">Loading…</li>';
    try {
      var res = await A.request("GET", "/admin/notifications?limit=6");
      list.innerHTML = res.notifications.length
        ? res.notifications
            .map(function (n) {
              var who = n.user || n.userSnapshot || {};
              return (
                '<li class="bell-item' + (n.isRead ? "" : " is-unread") + '"><a href="#notifications">' + D.avatarHtml(who, true) +
                '<span class="bell-item__body"><span>' + A.esc(n.message) + "</span><time>" + D.fmtDate(n.createdAt, true) + "</time></span></a></li>"
              );
            })
            .join("")
        : '<li class="bell-empty">No notifications yet.</li>';
    } catch (err) {
      list.innerHTML = '<li class="bell-empty">' + A.esc(err.message) + "</li>";
    }
  }

  $("bell-read-all").addEventListener("click", async function () {
    try {
      await window.VedvanAuth.request("PATCH", "/admin/notifications/read-all");
      if (window.VedvanDash) window.VedvanDash.refreshCounts();
      loadBell();
    } catch (err) {
      if (window.VedvanDash) window.VedvanDash.toast(err.message, true);
    }
  });

  /* ---------------- bottom navigation (phones + tablets) ---------------- */
  var bnav = document.createElement("nav");
  bnav.className = "bnav";
  bnav.setAttribute("aria-label", "Main");
  var sheet = document.createElement("div");
  sheet.className = "bsheet";
  sheet.hidden = true;
  sheet.innerHTML =
    '<div class="bsheet__scrim" data-close></div><div class="bsheet__panel" role="dialog" aria-label="More">' +
    '<div class="bsheet__grip"></div><div class="bsheet__grid" id="bsheet-grid"></div>' +
    '<button class="bsheet__logout" type="button"><svg class="ico"><use href="#i-logout"/></svg>Log out</button></div>';
  app.appendChild(bnav);
  app.appendChild(sheet);

  sheet.addEventListener("click", function (e) {
    if (e.target.closest("[data-close]") || e.target.closest("a[href]")) closeSheet();
  });
  sheet.querySelector(".bsheet__logout").addEventListener("click", function () {
    window.VedvanAuth.logout();
  });
  function openSheet() {
    sheet.hidden = false;
    void sheet.offsetWidth; // apply the closed position first so the slide-up animates
    sheet.classList.add("is-open");
  }
  function closeSheet() {
    if (sheet.hidden) return;
    sheet.classList.remove("is-open");
    setTimeout(function () {
      sheet.hidden = true;
    }, 220);
  }

  function itemHtml(a, cls) {
    var ico = a.querySelector("svg.ico");
    var text = a.getAttribute("data-short") || a.querySelector(".nav-text").textContent;
    var badge = a.querySelector(".badge");
    var b = badge && !badge.hidden && badge.textContent.trim() ? '<span class="bnav__badge">' + badge.textContent.trim() + "</span>" : "";
    return (
      '<a class="' + cls + (a.classList.contains("is-active") ? " is-active" : "") + '" href="' + a.getAttribute("href") + '">' +
      '<span class="bnav__ico">' + (ico ? ico.outerHTML : "") + b + "</span><span class=\"bnav__text\">" + text + "</span></a>"
    );
  }

  function syncBottom() {
    var links = Array.prototype.filter.call(nav.querySelectorAll("a[href]"), function (a) {
      return !a.hidden;
    });
    var main = links.length > BAR_SLOTS + 1 ? links.slice(0, BAR_SLOTS) : links;
    var rest = links.slice(main.length);
    var restActive = rest.some(function (a) {
      return a.classList.contains("is-active");
    });
    var restBadge = rest.some(function (a) {
      var b = a.querySelector(".badge");
      return b && !b.hidden && b.textContent.trim();
    });

    var html = main
      .map(function (a) {
        return itemHtml(a, "bnav__item");
      })
      .join("");
    if (rest.length) {
      html +=
        '<button class="bnav__item' + (restActive ? " is-active" : "") + '" type="button" data-more aria-haspopup="dialog">' +
        '<span class="bnav__ico"><svg class="ico"><use href="#i-more"/></svg>' + (restBadge ? '<span class="bnav__dot"></span>' : "") + "</span>" +
        '<span class="bnav__text">More</span></button>';
    }
    bnav.innerHTML = html;
    bnav.style.setProperty("--slots", main.length + (rest.length ? 1 : 0));
    $("bsheet-grid").innerHTML = rest
      .map(function (a) {
        return itemHtml(a, "bsheet__item");
      })
      .join("");
    var more = bnav.querySelector("[data-more]");
    if (more) more.addEventListener("click", openSheet);

    syncBell();
  }

  var queued = false;
  new MutationObserver(function () {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      syncBottom();
    });
  }).observe(nav, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "class"] });
  syncBottom();

  document.addEventListener("dash:route", function () {
    closeAll();
    closeSheet();
  });
})();
