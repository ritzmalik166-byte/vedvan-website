/*
 * Shared helpers for login, sign-up and dashboard pages.
 * The API address comes from .env (VEDVAN_API_URL) via js/env.js, which must load before this script.
 */
(function () {
  var API_BASE = window.VEDVAN_ENV.API_BASE;

  var TOKEN_KEY = "vedvan:token";
  var EMAIL_KEY = "vedvan:pendingEmail";

  // Path from the current page to the site root ("" or "../../"), set on <html data-root="...">
  var ROOT = document.documentElement.getAttribute("data-root") || "";

  var PAGES = {
    login: ROOT + "login.html",
    signup: ROOT + "signup.html",
    verify: ROOT + "verify-email.html",
    dashboard: ROOT + "dashboard/admin/index.html",
    pending: ROOT + "dashboard/admin/pending.html",
  };

  /**
   * Public address of a blog: <domain>/<slug>.html. Vercel (vercel.json) and the local dev server
   * (npm run dev) serve blog.html for it.
   */
  function blogUrl(slug, preview) {
    return "/" + encodeURIComponent(slug) + ".html" + (preview ? "?preview=1" : "");
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }
  function setToken(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
  }
  function clearToken() {
    localStorage.removeItem(TOKEN_KEY);
  }

  /**
   * fetch wrapper. Returns the JSON body; throws an Error with .status, .code, .data on failure.
   * body: plain object (sent as JSON) or FormData (sent as multipart).
   */
  async function request(method, path, body) {
    var headers = {};
    var token = getToken();
    if (token) headers.Authorization = "Bearer " + token;
    var isForm = typeof FormData !== "undefined" && body instanceof FormData;
    if (body && !isForm) headers["Content-Type"] = "application/json";

    var res;
    try {
      res = await fetch(API_BASE + path, {
        method: method,
        headers: headers,
        body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
      });
    } catch (e) {
      var netErr = new Error("Can't reach the server. Check your connection and try again.");
      netErr.code = "NETWORK";
      throw netErr;
    }

    var data = {};
    try {
      data = await res.json();
    } catch (e) {
      /* empty body */
    }

    if (!res.ok) {
      var err = new Error(data.message || "Something went wrong (" + res.status + ")");
      err.status = res.status;
      err.code = data.code;
      err.data = data;
      // Expired / invalid session: go back to login
      if (res.status === 401 && token && path !== "/auth/login") {
        clearToken();
        go("login", { reason: "session" });
      }
      throw err;
    }
    return data;
  }

  function go(page, params) {
    var url = PAGES[page] || page;
    if (params) url += "?" + new URLSearchParams(params).toString();
    location.replace(url);
  }

  /** Sends the user to the right page after login / get-me. */
  function routeAfterAuth(next) {
    go(next === "dashboard" ? "dashboard" : "pending");
  }

  function logout() {
    var token = getToken();
    if (token) request("POST", "/auth/logout").catch(function () {});
    clearToken();
    go("login");
  }

  // ---------- small UI helpers ----------
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---------- images ----------
  var API_URL = window.VEDVAN_ENV.API_URL;

  /** True when the image is already hosted on Cloudinary (res.cloudinary.com). */
  function isCloudinary(src) {
    try {
      return new URL(src).hostname === "res.cloudinary.com";
    } catch (e) {
      return false;
    }
  }

  /**
   * URL to put in an <img src>. Cloudinary images are used as they are, with no call to the image API.
   * Anything else is loaded through the image API (the backend's /uploads), e.g. "blogs/a/a.jpg" -> API_URL/uploads/blogs/a/a.jpg.
   */
  function imageUrl(src) {
    src = String(src == null ? "" : src).trim();
    if (!src || isCloudinary(src)) return src;
    if (/^(https?:|data:|blob:)/i.test(src)) return src; // already a full image API URL (or a local preview)
    return API_URL + "/uploads/" + src.replace(/^\/+/, "").replace(/^uploads\//, "");
  }

  function showAlert(el, message, type) {
    if (!el) return;
    el.className = "alert alert--" + (type || "error");
    el.textContent = message;
    el.hidden = !message;
  }

  function setLoading(button, loading) {
    if (!button) return;
    button.disabled = loading;
    button.classList.toggle("is-loading", loading);
  }

  function initPasswordToggles(root) {
    (root || document).querySelectorAll("[data-toggle-password]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var input = document.getElementById(btn.getAttribute("data-toggle-password"));
        var show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.textContent = show ? "Hide" : "Show";
      });
    });
  }

  function formData(form) {
    return Object.fromEntries(new FormData(form).entries());
  }

  window.VedvanAuth = {
    API_BASE: API_BASE,
    PAGES: PAGES,
    blogUrl: blogUrl,
    request: request,
    getToken: getToken,
    setToken: setToken,
    clearToken: clearToken,
    go: go,
    routeAfterAuth: routeAfterAuth,
    logout: logout,
    esc: esc,
    isCloudinary: isCloudinary,
    imageUrl: imageUrl,
    showAlert: showAlert,
    setLoading: setLoading,
    initPasswordToggles: initPasswordToggles,
    formData: formData,
    pendingEmail: {
      get: function () {
        return sessionStorage.getItem(EMAIL_KEY) || "";
      },
      set: function (v) {
        sessionStorage.setItem(EMAIL_KEY, v);
      },
      clear: function () {
        sessionStorage.removeItem(EMAIL_KEY);
      },
    },
  };
})();
