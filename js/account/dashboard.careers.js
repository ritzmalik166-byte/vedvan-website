/* Dashboard: career applications from careers.html (list, details, résumé view / download, status, notes, delete)
   and the "new" badge in the navigation. Loaded after dashboard.js.
   The API checks careers.view / careers.manage / careers.delete on every call. Résumés are private: they are
   fetched with the login token and opened from a local blob URL, never from a public link. */
(function () {
  var A = window.VedvanAuth;
  var esc = A.esc;
  var $ = function (id) {
    return document.getElementById(id);
  };
  var D = function () {
    return window.VedvanDash;
  };

  var STATUS = { NEW: "New", REVIEWING: "Reviewing", SHORTLISTED: "Shortlisted", REJECTED: "Rejected", HIRED: "Hired" };
  var STATUS_CLASS = { NEW: "new", REVIEWING: "pending", SHORTLISTED: "shortlisted", REJECTED: "rejected", HIRED: "received" };

  var state = { status: "", position: "", search: "", sort: "newest", page: 1 };
  var rows = {}; // id → application on the current page
  var current = null; // application open in the dialog
  var bound = false;
  var badgeTimer = null;
  var listCtrl = null;
  var positionsLoaded = false;

  function statusBadge(s) {
    return '<span class="badge badge--enq-' + STATUS_CLASS[s] + '">' + esc(STATUS[s] || s) + "</span>";
  }
  function phoneLink(p) {
    return '<a href="tel:' + esc(p) + '">' + esc(p.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2")) + "</a>";
  }
  function fmtSize(bytes) {
    if (!bytes) return "";
    return bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1024 / 1024).toFixed(1) + " MB";
  }
  function setBadge(n) {
    var el = $("nav-careers");
    el.textContent = n > 99 ? "99+" : n;
    el.hidden = !n;
  }

  /* ---------------- badge ---------------- */
  async function refreshBadge() {
    try {
      setBadge((await A.request("GET", "/careers/new-count")).count);
    } catch (err) {
      /* badge is optional */
    }
  }
  function startBadge() {
    refreshBadge();
    clearInterval(badgeTimer);
    badgeTimer = setInterval(refreshBadge, 60000);
  }

  /* ---------------- résumé (private file, fetched with the token) ---------------- */
  async function fetchResume(id) {
    var headers = {};
    var token = A.getToken();
    if (token) headers.Authorization = "Bearer " + token;
    var res;
    try {
      res = await fetch(A.API_BASE + "/careers/" + encodeURIComponent(id) + "/resume", { headers: headers });
    } catch (e) {
      throw new Error("Can't reach the server. Check your connection and try again.");
    }
    if (!res.ok) {
      var data = {};
      try {
        data = await res.json();
      } catch (e) {
        /* not JSON */
      }
      if (res.status === 401 && token) {
        A.clearToken();
        A.go("login", { reason: "session" });
      }
      throw new Error(data.message || "Could not load the résumé (" + res.status + ")");
    }
    return res.blob();
  }

  function fileNameFor(app) {
    var base = String(app.name || "applicant").replace(/[^\p{L}\p{N} ]/gu, "").trim().replace(/\s+/g, "-") || "applicant";
    return base + "-resume.pdf";
  }

  /** mode "view" opens the PDF in a new tab, "download" saves it. */
  async function openResume(app, mode, btn) {
    // Open the tab now, while the click still counts as a user action (pop-up blockers), then fill it in
    var tab = mode === "view" ? window.open("", "_blank") : null;
    if (tab) {
      try {
        tab.document.title = "Loading résumé…";
        tab.document.body.innerHTML = '<p style="font:16px system-ui;padding:24px;color:#5e6b60">Loading résumé…</p>';
      } catch (e) {
        /* cross-origin about:blank in some browsers */
      }
    }
    if (btn) A.setLoading(btn, true);
    try {
      var blob = await fetchResume(app._id);
      var url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      if (mode === "view" && tab) {
        tab.location.href = url;
      } else {
        var a = document.createElement("a");
        a.href = url;
        a.download = fileNameFor(app);
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (mode === "view") D().toast("Pop-ups are blocked, so the résumé was downloaded instead.");
      }
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 60000);
    } catch (err) {
      if (tab) tab.close();
      D().toast(err.message, true);
    } finally {
      if (btn) A.setLoading(btn, false);
    }
  }

  /* ---------------- list ---------------- */
  function show() {
    if (!bound) bind();
    load();
  }

  function row(app) {
    var d = D();
    var actions = ['<button class="btn btn--ghost btn--sm" data-open>View</button>'];
    if (d.hasPerm("careers.delete")) actions.push('<button class="btn btn--ghost btn--sm btn--danger-ghost" data-del aria-label="Delete application from ' + esc(app.name) + '">Delete</button>');
    var status = d.hasPerm("careers.manage")
      ? '<select class="enq-status-select enq-status-select--' + STATUS_CLASS[app.status] + '" data-status aria-label="Status for ' + esc(app.name) + '">' +
        Object.keys(STATUS)
          .map(function (s) {
            return '<option value="' + s + '"' + (s === app.status ? " selected" : "") + ">" + STATUS[s] + "</option>";
          })
          .join("") +
        "</select>"
      : statusBadge(app.status);
    var resume = app.resume || {};
    return (
      '<tr data-id="' + esc(app._id) + '"' + (app.status === "NEW" ? ' class="is-new"' : "") + ">" +
      '<td><div class="enq-person"><strong>' + esc(app.name) + "</strong>" +
      '<small><a href="mailto:' + esc(app.email) + '">' + esc(app.email) + "</a></small><small>" + phoneLink(app.phone) + "</small></div></td>" +
      '<td><span class="enq-type">' + esc(app.position) + '</span><small class="enq-source">' + esc(app.experience) + (app.coverLetter ? " · Cover letter" : "") + "</small></td>" +
      '<td><button class="car-file" type="button" data-resume title="Open ' + esc(resume.originalName || "résumé") + '">' +
      '<svg class="ico"><use href="#i-blog"/></svg><span>PDF</span><small>' + esc(fmtSize(resume.size)) + "</small></button></td>" +
      '<td class="nowrap">' + d.fmtDate(app.createdAt, true) + "</td>" +
      "<td>" + status + "</td>" +
      '<td><div class="row-actions">' + actions.join("") + "</div></td></tr>"
    );
  }

  function fillPositions(list) {
    if (positionsLoaded || !list || !list.length) return;
    positionsLoaded = true;
    $("car-position").insertAdjacentHTML(
      "beforeend",
      list
        .map(function (p) {
          return '<option value="' + esc(p) + '">' + esc(p) + "</option>";
        })
        .join("")
    );
  }

  async function load() {
    var d = D();
    document.querySelectorAll("#car-tabs button").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-status") === state.status);
    });
    var q = new URLSearchParams({ page: state.page, limit: 20, sort: state.sort });
    if (state.status) q.set("status", state.status);
    if (state.position) q.set("position", state.position);
    if (state.search) q.set("search", state.search);

    if (listCtrl) listCtrl.abort();
    listCtrl = new AbortController();
    var ctrl = listCtrl;
    var body = $("car-body");
    body.classList.add("is-loading");
    if (!body.children.length) body.innerHTML = '<tr><td colspan="6"><div class="empty"><span class="car-spinner" aria-hidden="true"></span> Loading applications…</div></td></tr>';
    try {
      var res = await A.request("GET", "/careers?" + q);
      if (ctrl.signal.aborted) return;
      fillPositions(res.positions);
      rows = {};
      res.applications.forEach(function (a) {
        rows[a._id] = a;
      });
      document.querySelectorAll("#car-tabs [data-count]").forEach(function (el) {
        var n = res.counts[el.getAttribute("data-count")] || 0;
        el.textContent = n;
        el.hidden = !n;
      });
      var filtered = state.status || state.position || state.search;
      body.innerHTML = res.applications.length
        ? res.applications.map(row).join("")
        : '<tr><td colspan="6"><div class="empty">' + (filtered ? "No applications match these filters." : "No applications yet. Applications from the Careers page will appear here.") + "</div></td></tr>";
      d.pager($("car-pager"), res, function (p) {
        state.page = p;
        load();
      });
      if (!state.position && !state.search) setBadge(res.counts.NEW);
    } catch (err) {
      if (ctrl.signal.aborted) return;
      body.innerHTML =
        '<tr><td colspan="6"><div class="empty car-error">' + esc(err.message) + ' <button class="btn btn--ghost btn--sm" type="button" data-retry>Try again</button></div></td></tr>';
      d.toast(err.message, true);
    } finally {
      if (!ctrl.signal.aborted) body.classList.remove("is-loading");
    }
  }

  /* ---------------- update / delete ---------------- */
  async function update(id, patch, message) {
    var res = await A.request("PATCH", "/careers/" + encodeURIComponent(id), patch);
    D().toast(message || res.message);
    refreshBadge();
    return res.application;
  }

  async function remove(id) {
    var app = rows[id] || current;
    var ok = await D().confirmDialog(
      "Delete the application from " + app.name + "?",
      "Their details, résumé and notes will be permanently deleted. This can't be undone.",
      "Delete"
    );
    if (!ok) return false;
    try {
      var res = await A.request("DELETE", "/careers/" + encodeURIComponent(id));
      D().toast(res.message);
      refreshBadge();
      load();
      return true;
    } catch (err) {
      D().toast(err.message, true);
      return false;
    }
  }

  /* ---------------- details dialog ---------------- */
  function openDialog(app) {
    var d = D();
    current = app;
    var canManage = d.hasPerm("careers.manage");
    $("car-d-name").textContent = app.name;
    $("car-d-sub").textContent = app.position + " · applied " + d.fmtDate(app.createdAt, true);
    $("car-d-badge").innerHTML = statusBadge(app.status);
    var items = [
      ["Email", '<a href="mailto:' + esc(app.email) + '">' + esc(app.email) + "</a>"],
      ["Phone", phoneLink(app.phone) + ' · <a href="https://wa.me/' + esc(app.phone.replace(/\D/g, "")) + '" target="_blank" rel="noopener">WhatsApp</a>'],
      ["Position", esc(app.position)],
      ["Experience", esc(app.experience)],
    ];
    $("car-d-list").innerHTML = items
      .map(function (i) {
        return "<dt>" + i[0] + "</dt><dd>" + i[1] + "</dd>";
      })
      .join("");
    var resume = app.resume || {};
    $("car-d-file").textContent = resume.originalName || "resume.pdf";
    $("car-d-size").textContent = [fmtSize(resume.size), "PDF"].filter(Boolean).join(" · ");
    $("car-d-cover").textContent = app.coverLetter || "";
    $("car-d-cover-wrap").hidden = !app.coverLetter;
    $("car-d-status").value = app.status;
    $("car-d-notes").value = app.notes || "";
    $("car-d-status").disabled = !canManage;
    $("car-d-notes").disabled = !canManage;
    $("car-d-save").hidden = !canManage;
    $("car-d-delete").hidden = !d.hasPerm("careers.delete");
    $("car-d-meta").textContent = app.updatedBy ? "Last updated by " + app.updatedBy.fullName + " · " + d.fmtDate(app.updatedAt, true) : "";
    $("car-dialog").showModal();
  }

  /* ---------------- events ---------------- */
  function bind() {
    bound = true;
    $("car-tabs").addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      state.status = b.getAttribute("data-status");
      state.page = 1;
      load();
    });
    $("car-position").addEventListener("change", function () {
      state.position = this.value;
      state.page = 1;
      load();
    });
    $("car-sort").addEventListener("change", function () {
      state.sort = this.value;
      state.page = 1;
      load();
    });
    var searchTimer;
    $("car-search").addEventListener("input", function () {
      var v = this.value.trim();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        state.search = v;
        state.page = 1;
        load();
      }, 300);
    });

    $("car-body").addEventListener("click", async function (e) {
      if (e.target.closest("[data-retry]")) return load();
      var tr = e.target.closest("tr[data-id]");
      if (!tr) return;
      var id = tr.getAttribute("data-id");
      var openBtn = e.target.closest("[data-open]");
      if (openBtn) {
        A.setLoading(openBtn, true);
        try {
          openDialog((await A.request("GET", "/careers/" + encodeURIComponent(id))).application);
        } catch (err) {
          D().toast(err.message, true);
        } finally {
          A.setLoading(openBtn, false);
        }
      } else if (e.target.closest("[data-resume]")) {
        openResume(rows[id], "view", e.target.closest("[data-resume]"));
      } else if (e.target.closest("[data-del]")) {
        remove(id);
      }
    });
    $("car-body").addEventListener("change", async function (e) {
      var sel = e.target.closest("[data-status]");
      if (!sel) return;
      var id = sel.closest("tr").getAttribute("data-id");
      var prev = rows[id].status;
      sel.disabled = true;
      try {
        await update(id, { status: sel.value }, "Marked as " + STATUS[sel.value].toLowerCase());
        load();
      } catch (err) {
        sel.value = prev;
        D().toast(err.message, true);
      } finally {
        sel.disabled = false;
      }
    });

    $("car-d-view").addEventListener("click", function () {
      openResume(current, "view", this);
    });
    $("car-d-download").addEventListener("click", function () {
      openResume(current, "download", this);
    });

    $("car-form").addEventListener("submit", async function (e) {
      if (e.submitter && e.submitter.value !== "save") return; // Close
      e.preventDefault();
      var btn = $("car-d-save");
      A.setLoading(btn, true);
      try {
        await update(current._id, { status: $("car-d-status").value, notes: $("car-d-notes").value });
        $("car-dialog").close();
        load();
      } catch (err) {
        D().toast(err.message, true);
      } finally {
        A.setLoading(btn, false);
      }
    });
    $("car-d-delete").addEventListener("click", async function () {
      $("car-dialog").close();
      if (!(await remove(current._id))) $("car-dialog").showModal();
    });
  }

  window.VedvanCareersDash = { show: show, startBadge: startBadge };
})();
