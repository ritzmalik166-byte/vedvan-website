/* Shared by blogs.html and blog.html: header behaviour, API calls and card markup. */
(function () {
  var API_BASE = window.VEDVAN_ENV.API_BASE; // from .env via js/env.js

  /* ---------- header: mobile menu + hide on scroll down ---------- */
  var header = document.getElementById("site-header");
  var toggle = document.querySelector(".nav-toggle");
  var menu = document.getElementById("mobile-menu");
  if (toggle && menu) {
    toggle.addEventListener("click", function () {
      var open = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      menu.classList.toggle("is-open", open);
    });
  }
  var lastY = window.scrollY;
  window.addEventListener(
    "scroll",
    function () {
      var y = window.scrollY;
      var menuOpen = toggle && toggle.getAttribute("aria-expanded") === "true";
      if (header && !menuOpen) header.classList.toggle("is-hidden", y > lastY && y > 160);
      lastY = y;
    },
    { passive: true }
  );

  /* ---------- visitor id for unique views (no personal data) ---------- */
  function sessionId() {
    var KEY = "vedvan:sid";
    try {
      var id = localStorage.getItem(KEY);
      if (!id) {
        id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
        localStorage.setItem(KEY, id);
      }
      return id;
    } catch (e) {
      return "";
    }
  }

  /** GET JSON from the API. With auth=true a logged-in team member's token is sent (draft previews). */
  async function get(path, opts) {
    opts = opts || {};
    var headers = { "X-Session-Id": sessionId() };
    var token = opts.auth && window.VedvanAuth && window.VedvanAuth.getToken();
    if (token) headers.Authorization = "Bearer " + token;
    var res = await fetch(API_BASE + path, { headers: headers, signal: opts.signal });
    if (res.status === 401 && token) return get(path, { signal: opts.signal }); // stale login: retry as a visitor
    var data = {};
    try {
      data = await res.json();
    } catch (e) {
      /* empty */
    }
    if (!res.ok) {
      var err = new Error(data.message || "Something went wrong (" + res.status + ")");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtDate(v) {
    return v ? new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "";
  }
  function initials(name) {
    return String(name || "V")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(function (p) {
        return p[0].toUpperCase();
      })
      .join("");
  }
  function authorName(a) {
    return (a && a.fullName) || "Vedvan Team";
  }
  function dp(a) {
    return a && a.userProfileImage
      ? '<span class="author__dp"><img src="' + esc(a.userProfileImage) + '" alt="" loading="lazy" /></span>'
      : '<span class="author__dp" aria-hidden="true">' + esc(initials(authorName(a))) + "</span>";
  }
  /** Author picture + name + date. */
  function authorHtml(a, date) {
    return (
      '<span class="author">' + dp(a) + '<span class="author__text"><span class="author__name">' + esc(authorName(a)) + "</span>" +
      (date ? '<time class="author__date" datetime="' + esc(date) + '">' + esc(fmtDate(date)) + "</time>" : "") + "</span></span>"
    );
  }
  function blogUrl(b) {
    return "/" + encodeURIComponent(b.blogSlug) + ".html";
  }
  var ARROW = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /** Card for the list page and "Keep reading". */
  function postCard(b, opts) {
    opts = opts || {};
    return (
      '<a class="post' + (opts.featured ? " post--featured" : "") + '" href="' + blogUrl(b) + '" style="animation-delay:' + (opts.delay || 0) + 'ms">' +
      '<div class="post__media"><img src="' + esc(b.imageSrc) + '" alt="' + esc(b.imageAlt || "") + '" loading="' + (opts.featured ? "eager" : "lazy") + '" />' +
      (opts.featured ? '<span class="tag-featured">Latest story</span>' : "") + "</div>" +
      '<div class="post__body"><p class="post__meta">' + (opts.noAuthor ? "<span>" + esc(fmtDate(b.publishedAt)) + "</span>" : "") + "<span>" + (b.readingTime || 1) + " min read</span></p>" +
      '<h2 class="post__title">' + esc(b.title) + "</h2>" +
      (b.excerpt ? '<p class="post__excerpt">' + esc(b.excerpt) + "</p>" : "") +
      '<div class="post__foot">' + (opts.noAuthor ? "<span></span>" : authorHtml(b.author, b.publishedAt)) + '<span class="post__arrow">' + ARROW + "</span></div></div></a>"
    );
  }

  window.VedvanBlog = {
    API_BASE: API_BASE,
    sessionId: sessionId,
    get: get,
    esc: esc,
    fmtDate: fmtDate,
    initials: initials,
    authorName: authorName,
    dp: dp,
    authorHtml: authorHtml,
    postCard: postCard,
    blogUrl: blogUrl,
  };
})();
