/* Dashboard: profile for every approved user, plus users / permissions / notifications for admins. */
(function () {
  var A = window.VedvanAuth;
  var esc = A.esc;
  var $ = function (id) {
    return document.getElementById(id);
  };

  var me = null;
  var isAdmin = false;
  var allFeatures = null; // cache of GET /admin/permissions (features registered in the backend)
  var usersState = { status: "pending", search: "", page: 1 };
  var empState = { search: "", page: 1 };
  var notesState = { unread: "true", page: 1 };

  if (!A.getToken()) return A.go("login");

  /* ---------------- helpers ---------------- */
  var toastTimer;
  function toast(message, isError) {
    var el = $("toast");
    el.textContent = message;
    el.classList.toggle("is-error", !!isError);
    el.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove("is-visible");
    }, 3500);
  }

  function fmtDate(value, withTime) {
    if (!value) return "–";
    var opts = withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" };
    return new Date(value).toLocaleString("en-IN", opts);
  }

  function initials(name) {
    return String(name || "?")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(function (p) {
        return p[0].toUpperCase();
      })
      .join("");
  }

  function avatarHtml(user, small) {
    var cls = "avatar" + (small ? " avatar--sm" : "");
    if (user && user.userProfileImage) {
      return '<img class="' + cls + '" src="' + esc(A.imageUrl(user.userProfileImage)) + '" alt="" />';
    }
    return '<div class="' + cls + '">' + esc(initials(user && user.fullName)) + "</div>";
  }

  function setAvatar(el, user) {
    if (user.userProfileImage) {
      el.innerHTML = '<img src="' + esc(A.imageUrl(user.userProfileImage)) + '" alt="' + esc(user.fullName) + '" style="width:100%;height:100%;object-fit:cover" />';
    } else {
      el.textContent = initials(user.fullName);
    }
  }

  var STATUS_LABEL = { active: "Active", pending: "Pending", blocked: "Blocked", email_unverified: "Email not verified" };
  function statusBadge(status) {
    return '<span class="badge badge--' + esc(status) + '">' + esc(STATUS_LABEL[status] || status) + "</span>";
  }

  function confirmDialog(title, text, okLabel) {
    return new Promise(function (resolve) {
      var dlg = $("confirm-dialog");
      $("confirm-title").textContent = title;
      $("confirm-text").textContent = text;
      $("confirm-ok").textContent = okLabel || "Confirm";
      dlg.returnValue = "";
      dlg.addEventListener(
        "close",
        function () {
          resolve(dlg.returnValue === "ok");
        },
        { once: true }
      );
      dlg.showModal();
    });
  }

  async function submitWith(form, fn) {
    var btn = form.querySelector("button[type=submit]");
    A.setLoading(btn, true);
    try {
      await fn();
    } finally {
      A.setLoading(btn, false);
    }
  }

  /* ---------------- start ---------------- */
  async function init() {
    try {
      var res = await A.request("GET", "/auth/me");
      if (res.next !== "dashboard") return A.go("pending");
      me = res.user;
    } catch (err) {
      if (err.status !== 401) $("loader").textContent = err.message;
      return;
    }

    isAdmin = me.role === "admin";
    document.querySelectorAll("[data-admin]").forEach(function (el) {
      el.hidden = !isAdmin;
    });
    applyFeatureVisibility();
    document.querySelectorAll("[data-logout]").forEach(function (b) {
      b.addEventListener("click", A.logout);
    });

    renderMe();
    bindProfile();
    if (isAdmin) {
      bindAdmin();
      refreshCounts();
      setInterval(refreshCounts, 60000);
    }

    // New-enquiry badge in the navigation (dashboard.enquiries.js)
    if (hasPerm("enquiries.view") && window.VedvanEnquiriesDash) window.VedvanEnquiriesDash.startBadge();
    // New-application badge (dashboard.careers.js)
    if (hasPerm("careers.view") && window.VedvanCareersDash) window.VedvanCareersDash.startBadge();

    $("loader").hidden = true;
    $("app").hidden = false;
    window.addEventListener("hashchange", route);
    route();
  }

  // me.access is worked out by the backend (lib/features.js): admins get every feature,
  // editors only what an admin assigned. The API checks the same rules on every request.
  function access() {
    return me.access || { features: [], permissions: [] };
  }
  function hasPerm(key) {
    return access().permissions.indexOf(key) !== -1;
  }
  function hasFeature(key) {
    return access().features.indexOf(key) !== -1;
  }

  /** Shows only the nav links / blocks for features this user has (data-feature="blogs"). */
  function applyFeatureVisibility() {
    document.querySelectorAll("[data-feature]").forEach(function (el) {
      el.hidden = !hasFeature(el.getAttribute("data-feature"));
    });
  }

  var ADMIN_VIEWS = ["overview", "users", "permissions", "notifications"];
  var VIEW_FEATURE = { blogs: "blogs", "blog-analytics": "analytics", "blog-activity": "activity", enquiries: "enquiries", careers: "careers" };
  function route() {
    var view = location.hash.slice(1) || (isAdmin ? "overview" : "profile");
    if (ADMIN_VIEWS.indexOf(view) !== -1 && !isAdmin) view = "profile";
    if (VIEW_FEATURE[view] && !hasFeature(VIEW_FEATURE[view])) view = "profile";
    if (!document.querySelector('[data-view="' + view + '"]')) view = "profile";

    document.querySelectorAll("[data-view]").forEach(function (s) {
      s.hidden = s.getAttribute("data-view") !== view;
    });
    document.querySelectorAll("#nav a").forEach(function (a) {
      a.classList.toggle("is-active", a.getAttribute("href") === "#" + view);
    });
    window.scrollTo(0, 0);
    document.dispatchEvent(new CustomEvent("dash:route", { detail: { view: view } }));

    if (view === "overview") loadOverview();
    if (view === "users") loadUsers();
    if (view === "permissions") loadPermissions();
    if (view === "notifications") loadNotes();
    if ((view === "blogs" || view === "blog-analytics" || view === "blog-activity") && window.VedvanBlogsDash) window.VedvanBlogsDash.show(view);
    if (view === "enquiries" && window.VedvanEnquiriesDash) window.VedvanEnquiriesDash.show();
    if (view === "careers" && window.VedvanCareersDash) window.VedvanCareersDash.show();
  }

  /* ---------------- profile ---------------- */
  function renderMe() {
    setAvatar($("profile-avatar"), me);
    setAvatar($("side-avatar"), me);
    $("side-name").textContent = me.fullName;
    $("side-role").textContent = me.role;
    setAvatar($("bar-avatar"), me);
    $("bar-name").textContent = me.fullName;
    $("bar-role").textContent = me.role;
    $("profile-name").textContent = me.fullName;
    $("profile-handle").textContent = "@" + me.userName;
    $("profile-status").outerHTML = '<span id="profile-status">' + statusBadge(me.accountStatus) + "</span>";
    $("profile-bio").textContent = me.userBio || "";
    $("profile-bio").hidden = !me.userBio;
    $("avatar-remove").hidden = !me.userProfileImage;
    $("current-email").textContent = me.email;
    $("greeting").textContent = "Welcome back, " + me.fullName.split(" ")[0] + ".";

    // Overview hero
    setAvatar($("ov-avatar"), me);
    $("ov-role").textContent = me.role === "admin" ? "Administrator" : "Editor";
    $("ov-name").textContent = me.fullName;
    $("ov-handle").textContent = "@" + me.userName;
    var bio = $("ov-bio");
    if (me.userBio) {
      bio.textContent = me.userBio;
      bio.classList.remove("is-empty");
    } else {
      bio.innerHTML = '<a href="#profile">Add a short bio</a> to introduce yourself to the team.';
      bio.classList.add("is-empty");
    }

    var perms = me.role === "admin" ? '<span class="badge">All (admin)</span>' : featureBadges(access().features) || "None yet – ask an admin";

    var rows = [
      ["Email", esc(me.email)],
      ["Phone", esc(me.phone || "–")],
      ["Role", '<span style="text-transform:capitalize">' + esc(me.role) + "</span>"],
      ["Features", '<div class="chips">' + perms + "</div>"],
      ["Approved", fmtDate(me.approvedAt)],
      ["Member since", fmtDate(me.createdAt)],
      ["Last login", fmtDate(me.lastLoginAt, true)],
    ];
    $("profile-details").innerHTML = rows
      .map(function (r) {
        return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>";
      })
      .join("");

    var f = $("profile-form");
    f.fullName.value = me.fullName || "";
    f.userName.value = me.userName || "";
    f.phone.value = me.phone || "";
    f.userBio.value = me.userBio || "";
    $("bio-count").textContent = f.userBio.value.length;
  }

  function bindProfile() {
    var pf = $("profile-form");
    pf.userBio.addEventListener("input", function () {
      $("bio-count").textContent = pf.userBio.value.length;
    });
    pf.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = A.formData(pf);
      submitWith(pf, async function () {
        try {
          var res = await A.request("PATCH", "/users/me", { fullName: d.fullName.trim(), userName: d.userName.trim(), phone: d.phone.trim(), userBio: d.userBio.trim() });
          me = res.user;
          renderMe();
          A.showAlert($("profile-alert"), "");
          toast("Profile updated");
        } catch (err) {
          A.showAlert($("profile-alert"), err.message);
        }
      });
    });

    // avatar
    $("avatar-input").addEventListener("change", async function (e) {
      var file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      var fd = new FormData();
      fd.append("image", file);
      try {
        toast("Uploading…");
        var res = await A.request("PUT", "/users/me/avatar", fd);
        me = res.user;
        renderMe();
        toast("Profile picture updated");
      } catch (err) {
        toast(err.message, true);
      }
    });
    $("avatar-remove").addEventListener("click", async function () {
      if (!(await confirmDialog("Remove profile picture?", "Your photo will be deleted.", "Remove"))) return;
      try {
        var res = await A.request("DELETE", "/users/me/avatar");
        me = res.user;
        renderMe();
        toast("Profile picture removed");
      } catch (err) {
        toast(err.message, true);
      }
    });

    // email change: request code → confirm code
    var ef = $("email-form");
    var of = $("email-otp-form");
    ef.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = A.formData(ef);
      submitWith(ef, async function () {
        try {
          var res = await A.request("POST", "/users/me/email", { newEmail: d.newEmail.trim(), password: d.password });
          $("e-pending").textContent = res.pendingEmail;
          ef.hidden = true;
          of.hidden = false;
          of.otp.focus();
          A.showAlert($("email-alert"), res.message, "success");
        } catch (err) {
          A.showAlert($("email-alert"), err.message);
        }
      });
    });
    of.otp.addEventListener("input", function () {
      of.otp.value = of.otp.value.replace(/\D/g, "").slice(0, 6);
    });
    of.addEventListener("submit", function (e) {
      e.preventDefault();
      submitWith(of, async function () {
        try {
          var res = await A.request("POST", "/users/me/email/verify", { otp: of.otp.value });
          me = res.user;
          renderMe();
          ef.reset();
          of.reset();
          of.hidden = true;
          ef.hidden = false;
          A.showAlert($("email-alert"), "Email updated to " + me.email, "success");
        } catch (err) {
          A.showAlert($("email-alert"), err.message);
        }
      });
    });
    $("email-cancel").addEventListener("click", function () {
      of.reset();
      of.hidden = true;
      ef.hidden = false;
      A.showAlert($("email-alert"), "");
    });

    // password
    var pw = $("password-form");
    pw.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = A.formData(pw);
      submitWith(pw, async function () {
        try {
          var res = await A.request("PATCH", "/users/me/password", d);
          A.setToken(res.token); // old tokens stop working
          pw.reset();
          A.showAlert($("password-alert"), "Password changed", "success");
        } catch (err) {
          A.showAlert($("password-alert"), err.message);
        }
      });
    });
  }

  /* ---------------- admin: counts + overview ---------------- */
  async function refreshCounts() {
    try {
      var s = (await A.request("GET", "/admin/stats")).stats;
      $("stat-pending").textContent = s.pending;
      $("stat-active").textContent = s.active;
      $("stat-blocked").textContent = s.blocked;
      $("stat-unverified").textContent = s.unverified;
      $("stat-unread").textContent = s.unreadNotifications;
      $("nav-pending").textContent = s.pending;
      $("nav-pending").hidden = !s.pending;
      $("nav-unread").textContent = s.unreadNotifications;
      $("nav-unread").hidden = !s.unreadNotifications;
    } catch (err) {
      /* counts are optional */
    }
  }

  async function loadOverview() {
    refreshCounts();
    if (window.VedvanBlogsDash) window.VedvanBlogsDash.overview();
    try {
      var [users, notes] = await Promise.all([
        A.request("GET", "/admin/users?status=pending&limit=5"),
        A.request("GET", "/admin/notifications?limit=5"),
      ]);
      $("overview-pending").innerHTML = users.users.length
        ? users.users.map(userRow).join("")
        : '<tr><td class="empty">No one is waiting for approval.</td></tr>';
      $("overview-notes").innerHTML = notes.notifications.length ? notes.notifications.map(noteItem).join("") : '<li class="empty">No activity yet.</li>';
    } catch (err) {
      toast(err.message, true);
    }
  }

  /* ---------------- admin: users ---------------- */
  function userRow(u) {
    var self = u._id === me._id;
    var feats = (u.access && u.access.features) || [];
    var perms = u.role === "admin" ? '<span class="badge">All</span>' : feats.length ? '<span class="badge">' + feats.length + "</span>" : "–";
    var actions = [];
    if (self) {
      actions.push('<span class="badge">You</span>');
    } else {
      var st = u.accountStatus;
      if (st === "pending") actions.push(btn("approve", "Approve", "primary"));
      if (st !== "email_unverified" && st !== "blocked" && u.role !== "admin") actions.push(btn("perms", "Assign features"));
      if (st === "active" && u.role !== "admin") actions.push(btn("revoke", "Revoke access"));
      if (st === "active") actions.push(btn("role", u.role === "admin" ? "Make editor" : "Make admin"));
      if (st === "blocked") actions.push(btn("unblock", "Unblock"));
      else if (st !== "email_unverified") actions.push(btn("block", "Block"));
      actions.push(btn("delete", "Delete", "danger"));
    }
    return (
      '<tr data-id="' + esc(u._id) + '" data-name="' + esc(u.fullName) + '" data-role="' + esc(u.role) + '">' +
      '<td><div class="user-cell">' + avatarHtml(u, true) + "<div><strong>" + esc(u.fullName) + "</strong><small>@" + esc(u.userName) + " · " + esc(u.email) + "</small></div></div></td>" +
      "<td>" + esc(u.phone || "–") + "</td>" +
      '<td style="text-transform:capitalize">' + esc(u.role) + "</td>" +
      "<td>" + statusBadge(u.accountStatus) + "</td>" +
      "<td>" + perms + "</td>" +
      '<td style="white-space:nowrap">' + fmtDate(u.createdAt) + "</td>" +
      '<td><div class="row-actions">' + actions.join("") + "</div></td></tr>"
    );
  }
  function btn(action, label, kind) {
    return '<button class="btn btn--sm btn--' + (kind || "ghost") + '" data-action="' + action + '">' + label + "</button>";
  }

  async function loadUsers() {
    var q = new URLSearchParams({ status: usersState.status, page: usersState.page, limit: 20 });
    if (usersState.search) q.set("search", usersState.search);
    document.querySelectorAll("#user-tabs button").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-status") === usersState.status);
    });
    try {
      var res = await A.request("GET", "/admin/users?" + q);
      $("users-body").innerHTML = res.users.length ? res.users.map(userRow).join("") : '<tr><td colspan="7" class="empty">No users here.</td></tr>';
      pager($("users-pager"), res, function (p) {
        usersState.page = p;
        loadUsers();
      });
    } catch (err) {
      toast(err.message, true);
    }
  }

  function pager(el, res, onPage) {
    if (res.pages <= 1) {
      el.innerHTML = res.total ? res.total + " total" : "";
      return;
    }
    el.innerHTML =
      res.total + " total · page " + res.page + " of " + res.pages +
      ' <button class="btn btn--ghost btn--sm" data-p="' + (res.page - 1) + '"' + (res.page <= 1 ? " disabled" : "") + ">Previous</button>" +
      ' <button class="btn btn--ghost btn--sm" data-p="' + (res.page + 1) + '"' + (res.page >= res.pages ? " disabled" : "") + ">Next</button>";
    el.querySelectorAll("[data-p]").forEach(function (b) {
      b.addEventListener("click", function () {
        onPage(Number(b.getAttribute("data-p")));
      });
    });
  }

  async function onUserAction(e) {
    var button = e.target.closest("[data-action]");
    if (!button) return;
    var row = button.closest("tr");
    var id = row.getAttribute("data-id");
    var name = row.getAttribute("data-name");
    var action = button.getAttribute("data-action");

    try {
      if (action === "perms") return openPermDialog(id);
      if (action === "approve") {
        await A.request("PATCH", "/admin/users/" + id + "/approve", {});
        toast(name + " approved. Assign their features from Permissions.");
      }
      if (action === "revoke") {
        if (!(await confirmDialog("Revoke access?", name + " will go back to waiting for approval.", "Revoke"))) return;
        await A.request("PATCH", "/admin/users/" + id + "/revoke");
        toast("Access revoked");
      }
      if (action === "block" || action === "unblock") {
        var block = action === "block";
        if (block && !(await confirmDialog("Block " + name + "?", "They won't be able to log in until you unblock them.", "Block"))) return;
        await A.request("PATCH", "/admin/users/" + id + "/status", { isActive: !block });
        toast(name + (block ? " blocked" : " unblocked"));
      }
      if (action === "role") {
        var role = row.getAttribute("data-role") === "admin" ? "editor" : "admin";
        if (!(await confirmDialog("Make " + name + " " + role + "?", role === "admin" ? "Admins have every feature and can approve users and assign features." : "They will lose admin access and start with no features until you assign them.", "Confirm"))) return;
        await A.request("PATCH", "/admin/users/" + id + "/role", { role: role });
        toast(name + " is now " + role);
      }
      if (action === "delete") {
        if (!(await confirmDialog("Delete " + name + "?", "Their account and all their uploaded images will be permanently deleted.", "Delete"))) return;
        await A.request("DELETE", "/admin/users/" + id);
        toast(name + " deleted");
      }
      refreshCounts();
      if (location.hash === "#overview" || !location.hash) loadOverview();
      else loadUsers();
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function getAllFeatures(force) {
    if (!allFeatures || force) allFeatures = (await A.request("GET", "/admin/permissions")).features;
    return allFeatures;
  }

  var FEATURE_NAMES = { blogs: "Blogs", analytics: "Blog analytics", activity: "Dashboard activities", enquiries: "Enquiries", careers: "Careers" };
  function featureBadges(keys) {
    return (keys || [])
      .map(function (k) {
        var f = (allFeatures || []).filter(function (x) {
          return x.key === k;
        })[0];
        return '<span class="badge">' + esc(f ? f.name : FEATURE_NAMES[k] || k) + "</span>";
      })
      .join("");
  }

  /** Dialog: tick features (or single actions inside a feature) for one employee. */
  async function openPermDialog(userId) {
    var [features, res] = await Promise.all([getAllFeatures(), A.request("GET", "/admin/users/" + userId)]);
    var user = res.user;
    var has = user.permissions || [];
    $("perm-dialog-title").textContent = "Assign features to " + user.fullName;
    $("perm-dialog-list").innerHTML = features
      .map(function (f) {
        var single = f.permissions.length === 1;
        var head =
          '<label class="check check--feature"><input type="checkbox" data-feature-toggle="' + esc(f.key) + '"' + (single ? ' value="' + esc(f.permissions[0].key) + '"' : "") + " /><span><strong>" + esc(f.name) + "</strong><small>" + esc(f.description || "") + "</small></span></label>";
        if (single) return '<div class="feature-group" data-group="' + esc(f.key) + '">' + head + "</div>";
        var items = f.permissions
          .map(function (p) {
            return '<label class="check check--sub"><input type="checkbox" value="' + esc(p.key) + '"' + (has.indexOf(p.key) !== -1 ? " checked" : "") + " /><span>" + esc(p.name) + "</span></label>";
          })
          .join("");
        return '<div class="feature-group" data-group="' + esc(f.key) + '">' + head + items + "</div>";
      })
      .join("");

    var dlg = $("perm-dialog");
    // feature checkbox = all of its actions; reflect partial selection
    function sync(group) {
      var toggle = group.querySelector("[data-feature-toggle]");
      var subs = group.querySelectorAll(".check--sub input");
      if (!subs.length) return;
      var on = Array.prototype.filter.call(subs, function (i) {
        return i.checked;
      }).length;
      toggle.checked = on === subs.length;
      toggle.indeterminate = on > 0 && on < subs.length;
    }
    dlg.querySelectorAll(".feature-group").forEach(function (g) {
      var toggle = g.querySelector("[data-feature-toggle]");
      if (toggle.value && toggle.value !== "on") toggle.checked = has.indexOf(toggle.value) !== -1;
      sync(g);
    });
    function onChange(e) {
      var g = e.target.closest(".feature-group");
      if (!g) return;
      if (e.target.hasAttribute("data-feature-toggle")) {
        g.querySelectorAll(".check--sub input").forEach(function (i) {
          i.checked = e.target.checked;
        });
      }
      sync(g);
    }
    dlg.addEventListener("change", onChange);

    dlg.returnValue = "";
    dlg.addEventListener(
      "close",
      async function () {
        dlg.removeEventListener("change", onChange);
        if (dlg.returnValue !== "save") return;
        var keys = Array.prototype.map
          .call(dlg.querySelectorAll(".check--sub input:checked, [data-feature-toggle][value]:checked"), function (i) {
            return i.value;
          })
          .filter(function (v) {
            return v && v !== "on";
          });
        try {
          var r = await A.request("PUT", "/admin/users/" + userId + "/permissions", { permissions: keys });
          toast(r.message);
          if (location.hash === "#users") loadUsers();
          if (location.hash === "#permissions") loadPermissions();
        } catch (err) {
          toast(err.message, true);
        }
      },
      { once: true }
    );
    dlg.showModal();
  }

  /* ---------------- admin: permissions (assign features to employees) ---------------- */
  function empRow(u) {
    var feats = (u.access && u.access.features) || [];
    return (
      '<tr data-id="' + esc(u._id) + '">' +
      '<td><div class="user-cell">' + avatarHtml(u, true) + "<div><strong>" + esc(u.fullName) + "</strong><small>@" + esc(u.userName) + " · " + esc(u.email) + "</small></div></div></td>" +
      '<td><div class="chips" style="justify-content:flex-start">' + (featureBadges(feats) || '<span style="color:var(--muted)">No features yet</span>') + "</div></td>" +
      '<td><div class="row-actions">' + btn("assign", "Assign features", "primary") + "</div></td></tr>"
    );
  }

  async function loadEmployees() {
    var q = new URLSearchParams({ status: "active", role: "editor", page: empState.page, limit: 20 });
    if (empState.search) q.set("search", empState.search);
    try {
      var res = await A.request("GET", "/admin/users?" + q);
      $("emp-count").textContent = res.total + " approved employee" + (res.total === 1 ? "" : "s");
      $("emp-body").innerHTML = res.users.length
        ? res.users.map(empRow).join("")
        : '<tr><td colspan="3" class="empty">No approved employees' + (empState.search ? " match your search" : " yet. Approve sign-ups in Users first") + ".</td></tr>";
      pager($("emp-pager"), res, function (p) {
        empState.page = p;
        loadEmployees();
      });
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function loadPermissions() {
    try {
      var features = await getAllFeatures(true);
      $("perm-count").textContent = "Registered in the backend · admins always have all " + features.length;
      $("perm-list").innerHTML = features
        .map(function (f) {
          var actions = f.permissions
            .map(function (p) {
              return esc(p.name);
            })
            .join(" · ");
          return (
            '<div class="perm"><div><strong>' + esc(f.name) + "</strong>" +
            "<p>" + esc(f.description || "") + "</p><p>" + actions + "</p></div>" +
            '<span class="badge">' + f.userCount + " employee" + (f.userCount === 1 ? "" : "s") + "</span></div>"
          );
        })
        .join("");
    } catch (err) {
      toast(err.message, true);
    }
    loadEmployees();
  }

  /* ---------------- admin: notifications ---------------- */
  var FIELD = { fullName: "Name", userName: "Username", email: "Email", phone: "Phone" };
  function noteItem(n) {
    var who = n.user || n.userSnapshot || {};
    var changes = (n.changes || [])
      .map(function (c) {
        return "<div>" + esc(FIELD[c.field] || c.field) + ": <del>" + esc(c.from || "empty") + "</del> → <ins>" + esc(c.to || "empty") + "</ins></div>";
      })
      .join("");
    return (
      '<li class="note' + (n.isRead ? "" : " is-unread") + '" data-id="' + esc(n._id) + '">' + avatarHtml(who, true) +
      '<div class="note__body"><p>' + esc(n.message) + "</p>" + (changes ? '<div class="note__changes">' + changes + "</div>" : "") +
      '<time datetime="' + esc(n.createdAt) + '">' + fmtDate(n.createdAt, true) + "</time></div>" +
      (n.isRead ? "" : '<button class="btn btn--ghost btn--sm" data-read>Mark read</button>') + "</li>"
    );
  }

  async function loadNotes() {
    document.querySelectorAll("#note-tabs button").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-unread") === notesState.unread);
    });
    try {
      var q = new URLSearchParams({ page: notesState.page, limit: 20 });
      if (notesState.unread === "true") q.set("unread", "true");
      var res = await A.request("GET", "/admin/notifications?" + q);
      $("notes-list").innerHTML = res.notifications.length
        ? res.notifications.map(noteItem).join("")
        : '<li class="empty">' + (notesState.unread === "true" ? "You're all caught up." : "No activity yet.") + "</li>";
      pager($("notes-pager"), res, function (p) {
        notesState.page = p;
        loadNotes();
      });
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function onNoteClick(e) {
    var b = e.target.closest("[data-read]");
    if (!b) return;
    var id = b.closest("[data-id]").getAttribute("data-id");
    try {
      await A.request("PATCH", "/admin/notifications/" + id + "/read");
      refreshCounts();
      if (location.hash === "#notifications") loadNotes();
      else loadOverview();
    } catch (err) {
      toast(err.message, true);
    }
  }

  /* ---------------- admin bindings ---------------- */
  function bindAdmin() {
    $("users-body").addEventListener("click", onUserAction);
    $("overview-pending").addEventListener("click", onUserAction);
    $("notes-list").addEventListener("click", onNoteClick);
    $("overview-notes").addEventListener("click", onNoteClick);

    document.querySelectorAll("[data-users-tab]").forEach(function (a) {
      a.addEventListener("click", function () {
        usersState.status = a.getAttribute("data-users-tab");
        usersState.page = 1;
      });
    });
    $("user-tabs").addEventListener("click", function (e) {
      var b = e.target.closest("[data-status]");
      if (!b) return;
      usersState.status = b.getAttribute("data-status");
      usersState.page = 1;
      loadUsers();
    });
    var searchTimer;
    $("user-search").addEventListener("input", function (e) {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        usersState.search = e.target.value.trim();
        usersState.page = 1;
        loadUsers();
      }, 300);
    });

    $("note-tabs").addEventListener("click", function (e) {
      var b = e.target.closest("[data-unread]");
      if (!b) return;
      notesState.unread = b.getAttribute("data-unread");
      notesState.page = 1;
      loadNotes();
    });
    $("read-all").addEventListener("click", async function () {
      try {
        var res = await A.request("PATCH", "/admin/notifications/read-all");
        toast(res.message);
        refreshCounts();
        loadNotes();
      } catch (err) {
        toast(err.message, true);
      }
    });

    $("emp-body").addEventListener("click", function (e) {
      var b = e.target.closest('[data-action="assign"]');
      if (!b) return;
      openPermDialog(b.closest("tr").getAttribute("data-id")).catch(function (err) {
        toast(err.message, true);
      });
    });
    var empTimer;
    $("emp-search").addEventListener("input", function (e) {
      clearTimeout(empTimer);
      empTimer = setTimeout(function () {
        empState.search = e.target.value.trim();
        empState.page = 1;
        loadEmployees();
      }, 300);
    });
  }

  // Shared with dashboard.blogs.js
  window.VedvanDash = {
    toast: toast,
    refreshCounts: function () {
      if (isAdmin) refreshCounts();
    },
    isAdmin: function () {
      return isAdmin;
    },
    confirmDialog: confirmDialog,
    fmtDate: fmtDate,
    avatarHtml: avatarHtml,
    pager: pager,
    hasPerm: function (key) {
      return hasPerm(key);
    },
    hasFeature: function (key) {
      return hasFeature(key);
    },
    me: function () {
      return me;
    },
  };

  init();
})();
