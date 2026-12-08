/* Dashboard: website enquiries (list, details, status, notes, delete) and the "new" badge in the navigation.
   Loaded after dashboard.js. The API checks enquiries.view / enquiries.manage / enquiries.delete on every call. */
(function () {
  var A = window.VedvanAuth;
  var esc = A.esc;
  var $ = function (id) {
    return document.getElementById(id);
  };
  var D = function () {
    return window.VedvanDash;
  };

  var TYPE = { SITE_VISIT: "Site visit", PRIVATE_PRESENTATION: "Private presentation", BROCHURE: "Brochure" };
  var STATUS = { NEW_ENQUIRY: "New", PENDING: "Pending", RECEIVED: "Received" };
  var STATUS_CLASS = { NEW_ENQUIRY: "new", PENDING: "pending", RECEIVED: "received" };

  var state = { status: "", type: "", search: "", sort: "newest", page: 1 };
  var rows = {}; // id → enquiry on the current page
  var current = null; // enquiry open in the dialog
  var bound = false;
  var badgeTimer = null;
  var listCtrl = null;

  function statusBadge(s) {
    return '<span class="badge badge--enq-' + STATUS_CLASS[s] + '">' + esc(STATUS[s] || s) + "</span>";
  }
  function fmtDay(value) {
    if (!value) return "–";
    // Preferred dates are calendar days stored at UTC midnight
    return new Date(value).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "UTC" });
  }
  function phoneLink(p) {
    return '<a href="tel:' + esc(p) + '">' + esc(p.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2")) + "</a>";
  }
  function sourceText(src) {
    if (!src) return "Website";
    if (src === "home") return "Home page";
    if (src.indexOf("blog:") === 0) return "Blog: " + src.slice(5);
    return src;
  }

  /* ---------------- badge ---------------- */
  async function refreshBadge() {
    try {
      var n = (await A.request("GET", "/enquiries/new-count")).count;
      var el = $("nav-enquiries");
      el.textContent = n > 99 ? "99+" : n;
      el.hidden = !n;
    } catch (err) {
      /* badge is optional */
    }
  }
  function startBadge() {
    refreshBadge();
    clearInterval(badgeTimer);
    badgeTimer = setInterval(refreshBadge, 60000);
  }

  /* ---------------- list ---------------- */
  function show() {
    if (!bound) bind();
    load();
  }

  function row(e) {
    var d = D();
    var actions = ['<button class="btn btn--ghost btn--sm" data-open>View</button>'];
    if (d.hasPerm("enquiries.delete")) actions.push('<button class="btn btn--ghost btn--sm btn--danger-ghost" data-del aria-label="Delete enquiry from ' + esc(e.name) + '">Delete</button>');
    var status = d.hasPerm("enquiries.manage")
      ? '<select class="enq-status-select enq-status-select--' + STATUS_CLASS[e.status] + '" data-status aria-label="Status for ' + esc(e.name) + '">' +
        Object.keys(STATUS)
          .map(function (s) {
            return '<option value="' + s + '"' + (s === e.status ? " selected" : "") + ">" + STATUS[s] + "</option>";
          })
          .join("") +
        "</select>"
      : statusBadge(e.status);
    return (
      '<tr data-id="' + esc(e._id) + '"' + (e.status === "NEW_ENQUIRY" ? ' class="is-new"' : "") + ">" +
      '<td><div class="enq-person"><strong>' + esc(e.name) + "</strong>" +
      '<small><a href="mailto:' + esc(e.email) + '">' + esc(e.email) + "</a></small><small>" + phoneLink(e.phone) + "</small></div></td>" +
      '<td><span class="enq-type enq-type--' + esc(e.enquiryType.toLowerCase()) + '">' + esc(TYPE[e.enquiryType] || e.enquiryType) + "</span>" +
      '<small class="enq-source">' + esc(sourceText(e.source)) + "</small></td>" +
      "<td>" + (e.enquiryType === "BROCHURE" ? '<span class="muted">Not needed</span>' : fmtDay(e.preferredDate)) + "</td>" +
      '<td class="nowrap">' + d.fmtDate(e.createdAt, true) + "</td>" +
      "<td>" + status + "</td>" +
      '<td><div class="row-actions">' + actions.join("") + "</div></td></tr>"
    );
  }

  async function load() {
    var d = D();
    document.querySelectorAll("#enq-tabs button").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-status") === state.status);
    });
    var q = new URLSearchParams({ page: state.page, limit: 20, sort: state.sort });
    if (state.status) q.set("status", state.status);
    if (state.type) q.set("type", state.type);
    if (state.search) q.set("search", state.search);

    if (listCtrl) listCtrl.abort();
    listCtrl = new AbortController();
    var ctrl = listCtrl;
    var body = $("enq-body");
    body.classList.add("is-loading");
    try {
      var res = await A.request("GET", "/enquiries?" + q);
      if (ctrl.signal.aborted) return;
      rows = {};
      res.enquiries.forEach(function (e) {
        rows[e._id] = e;
      });
      document.querySelectorAll("#enq-tabs [data-count]").forEach(function (el) {
        var n = res.counts[el.getAttribute("data-count")] || 0;
        el.textContent = n;
        el.hidden = !n;
      });
      var filtered = state.status || state.type || state.search;
      body.innerHTML = res.enquiries.length
        ? res.enquiries.map(row).join("")
        : '<tr><td colspan="6"><div class="empty">' + (filtered ? "No enquiries match these filters." : "No enquiries yet. Requests from the website will appear here.") + "</div></td></tr>";
      d.pager($("enq-pager"), res, function (p) {
        state.page = p;
        load();
      });
      $("nav-enquiries").textContent = res.counts.NEW_ENQUIRY > 99 ? "99+" : res.counts.NEW_ENQUIRY;
      if (!state.type && !state.search) $("nav-enquiries").hidden = !res.counts.NEW_ENQUIRY;
    } catch (err) {
      if (!ctrl.signal.aborted) d.toast(err.message, true);
    } finally {
      if (!ctrl.signal.aborted) body.classList.remove("is-loading");
    }
  }

  /* ---------------- update / delete ---------------- */
  async function update(id, patch, message) {
    var res = await A.request("PATCH", "/enquiries/" + encodeURIComponent(id), patch);
    D().toast(message || res.message);
    refreshBadge();
    return res.enquiry;
  }

  async function remove(id) {
    var e = rows[id] || current;
    var ok = await D().confirmDialog("Delete the enquiry from " + e.name + "?", "Their contact details and notes will be permanently deleted. This can't be undone.", "Delete");
    if (!ok) return false;
    try {
      var res = await A.request("DELETE", "/enquiries/" + encodeURIComponent(id));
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
  function openDialog(e) {
    var d = D();
    current = e;
    var canManage = d.hasPerm("enquiries.manage");
    $("enq-d-name").textContent = e.name;
    $("enq-d-sub").textContent = (TYPE[e.enquiryType] || e.enquiryType) + " request · " + d.fmtDate(e.createdAt, true);
    $("enq-d-badge").innerHTML = statusBadge(e.status);
    var items = [
      ["Email", '<a href="mailto:' + esc(e.email) + '">' + esc(e.email) + "</a>"],
      ["Phone", phoneLink(e.phone) + ' · <a href="https://wa.me/' + esc(e.phone.replace(/\D/g, "")) + '" target="_blank" rel="noopener">WhatsApp</a>'],
      ["Request", esc(TYPE[e.enquiryType] || e.enquiryType)],
    ];
    if (e.enquiryType !== "BROCHURE") items.push(["Preferred date", fmtDay(e.preferredDate)]);
    items.push(["Came from", esc(sourceText(e.source))]);
    if (e.message) items.push(["Message", esc(e.message)]);
    $("enq-d-list").innerHTML = items
      .map(function (i) {
        return "<dt>" + i[0] + "</dt><dd>" + i[1] + "</dd>";
      })
      .join("");
    $("enq-d-status").value = e.status;
    $("enq-d-notes").value = e.notes || "";
    $("enq-d-status").disabled = !canManage;
    $("enq-d-notes").disabled = !canManage;
    $("enq-d-save").hidden = !canManage;
    $("enq-d-delete").hidden = !d.hasPerm("enquiries.delete");
    $("enq-d-meta").textContent = e.updatedBy ? "Last updated by " + e.updatedBy.fullName + " · " + d.fmtDate(e.updatedAt, true) : "";
    $("enq-dialog").showModal();
  }

  /* ---------------- events ---------------- */
  function bind() {
    bound = true;
    $("enq-tabs").addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      state.status = b.getAttribute("data-status");
      state.page = 1;
      load();
    });
    $("enq-type").addEventListener("change", function () {
      state.type = this.value;
      state.page = 1;
      load();
    });
    $("enq-sort").addEventListener("change", function () {
      state.sort = this.value;
      state.page = 1;
      load();
    });
    var searchTimer;
    $("enq-search").addEventListener("input", function () {
      var v = this.value.trim();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        state.search = v;
        state.page = 1;
        load();
      }, 300);
    });

    $("enq-body").addEventListener("click", async function (e) {
      var tr = e.target.closest("tr[data-id]");
      if (!tr) return;
      var id = tr.getAttribute("data-id");
      if (e.target.closest("[data-open]")) {
        try {
          openDialog((await A.request("GET", "/enquiries/" + encodeURIComponent(id))).enquiry);
        } catch (err) {
          D().toast(err.message, true);
        }
      } else if (e.target.closest("[data-del]")) {
        remove(id);
      }
    });
    $("enq-body").addEventListener("change", async function (e) {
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

    $("enq-form").addEventListener("submit", async function (e) {
      if (e.submitter && e.submitter.value !== "save") return; // Close
      e.preventDefault();
      var btn = $("enq-d-save");
      A.setLoading(btn, true);
      try {
        await update(current._id, { status: $("enq-d-status").value, notes: $("enq-d-notes").value });
        $("enq-dialog").close();
        load();
      } catch (err) {
        D().toast(err.message, true);
      } finally {
        A.setLoading(btn, false);
      }
    });
    $("enq-d-delete").addEventListener("click", async function () {
      $("enq-dialog").close();
      if (!(await remove(current._id))) $("enq-dialog").showModal();
    });
  }

  window.VedvanEnquiriesDash = { show: show, startBadge: startBadge };
})();
