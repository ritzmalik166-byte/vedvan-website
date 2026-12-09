/* Dashboard: blog list (create / edit / delete) and blog analytics. Loaded after dashboard.js. */
(function () {
  var A = window.VedvanAuth;
  var esc = A.esc;
  var $ = function (id) {
    return document.getElementById(id);
  };
  var D = function () {
    return window.VedvanDash;
  };

  var blogState = { status: "", category: "", search: "", page: 1 };
  var baState = { days: 30, blog: "" };
  var bound = false;
  var lastAnalytics = null;
  var ovState = { days: 30, bound: false, last: null };

  // Where each analytics value is drawn: the full report page, or the overview grid
  var REPORT_IDS = { views: "ba-views", unique: "ba-unique", visitors: "ba-visitors", alltime: "ba-alltime", range: "ba-range-label", blogcount: "ba-blogcount", chart: "ba-chart", table: "ba-table", top: "ba-top", devices: "ba-devices" };
  var OVERVIEW_IDS = { views: "ov-views", unique: "ov-unique", visitors: "ov-visitors", alltime: "ov-alltime", blogcount: "ov-blogcount", chart: "ov-chart", top: "ov-top", devices: "ov-devices", topLimit: 5 };

  var nf = new Intl.NumberFormat("en-IN");
  var STATUS = { published: "Published", draft: "Draft", archived: "Archived" };

  function show(view) {
    if (!bound) bind();
    if (view === "blogs") loadBlogs();
    if (view === "blog-analytics") loadAnalytics();
    if (view === "blog-activity") loadActivity();
  }

  /* ================================================================ */
  /* Blog activity (feature "activity")                                           */
  /* ================================================================ */
  var actState = { action: "", search: "", page: 1 };
  var actBound = false;
  var ACTION_TEXT = {
    created: "created",
    published: "published",
    unpublished: "unpublished",
    archived: "archived",
    moved_to_draft: "moved to drafts",
    updated: "updated",
    deleted: "deleted",
  };
  var FIELD_LABEL = {
    title: "Title",
    blogSlug: "URL",
    status: "Status",
    category: "Category",
    content: "Content",
    excerpt: "Excerpt",
    imageAlt: "Image text",
    metaTitle: "Meta title",
    metaDescription: "Meta description",
    metaKeywords: "Keywords",
    cover: "Cover image",
  };
  function fieldValue(field, v) {
    if (v === undefined || v === null || v === "") return '<em class="act-empty">empty</em>';
    if (field === "status") return esc(STATUS[v] || v);
    if (field === "blogSlug") return "/" + esc(v) + ".html";
    return esc(v);
  }
  function changeLine(c) {
    var label = FIELD_LABEL[c.field] || c.field;
    if (c.field === "cover") return "<li><strong>" + label + "</strong> replaced</li>";
    if (c.from === undefined || c.from === null) return "<li><strong>" + label + "</strong>: " + fieldValue(c.field, c.to) + "</li>";
    return "<li><strong>" + label + "</strong>: " + fieldValue(c.field, c.from) + ' <span class="act-arrow">→</span> ' + fieldValue(c.field, c.to) + "</li>";
  }
  function activityItem(a) {
    var d = D();
    var who = a.user ? a.user.fullName : (a.userSnapshot && a.userSnapshot.fullName) || "Former member";
    var title = esc(a.blogTitle || "Untitled");
    var blogLink = a.action !== "deleted" && a.status === "published" && a.blogSlug ? '<a href="' + esc(A.blogUrl(a.blogSlug)) + '" target="_blank" rel="noopener">' + title + "</a>" : "<span>" + title + "</span>";
    // A creation's only change is its starting status: say it in words instead
    var changes = a.action === "created" ? [] : a.changes || [];
    var createdAs = a.action === "created" && a.status ? ' <span class="badge badge--' + esc(a.status) + '">' + esc(STATUS[a.status] || a.status) + "</span>" : "";
    return (
      '<li class="act-item act-item--' + esc(a.action) + '">' +
      '<span class="act-dot" aria-hidden="true"></span>' +
      '<div class="act-body"><p class="act-line"><strong>' + esc(who) + "</strong> " + ACTION_TEXT[a.action] + " " + blogLink + createdAs + "</p>" +
      (changes.length ? '<ul class="act-changes">' + changes.map(changeLine).join("") + "</ul>" : "") +
      '<time datetime="' + esc(a.createdAt) + '">' + d.fmtDate(a.createdAt, true) + "</time></div></li>"
    );
  }
  async function loadActivity() {
    var d = D();
    if (!actBound) {
      actBound = true;
      $("act-action").addEventListener("change", function () {
        actState.action = this.value;
        actState.page = 1;
        loadActivity();
      });
      var t;
      $("act-search").addEventListener("input", function () {
        var v = this.value.trim();
        clearTimeout(t);
        t = setTimeout(function () {
          actState.search = v;
          actState.page = 1;
          loadActivity();
        }, 300);
      });
    }
    var q = new URLSearchParams({ page: actState.page, limit: 20 });
    if (actState.action) q.set("action", actState.action);
    if (actState.search) q.set("search", actState.search);
    var list = $("act-list");
    list.classList.add("is-loading");
    try {
      var res = await A.request("GET", "/blogs/activity?" + q);
      list.innerHTML = res.activity.length ? res.activity.map(activityItem).join("") : '<li class="empty">No blog activity yet.</li>';
      d.pager($("act-pager"), res, function (p) {
        actState.page = p;
        loadActivity();
      });
    } catch (err) {
      d.toast(err.message, true);
    } finally {
      list.classList.remove("is-loading");
    }
  }

  /* ================================================================ */
  /* Blog list                                                         */
  /* ================================================================ */
  function blogCard(b) {
    var d = D();
    var actions = [];
    if (b.status === "published") actions.push('<a class="btn btn--ghost btn--sm" href="' + esc(A.blogUrl(b.blogSlug)) + '" target="_blank" rel="noopener">View</a>');
    else actions.push('<a class="btn btn--ghost btn--sm" href="' + esc(A.blogUrl(b.blogSlug, true)) + '" target="_blank" rel="noopener">Preview</a>');
    if (d.hasPerm("blogs.edit")) actions.push('<a class="btn btn--primary btn--sm" href="blog-editor.html?id=' + encodeURIComponent(b._id) + '">Edit</a>');
    if (d.hasPerm("blogs.delete")) actions.push('<button class="btn btn--ghost btn--sm btn--danger-ghost" data-del-blog>Delete</button>');

    var date = b.status === "published" ? "Published " + d.fmtDate(b.publishedAt) : "Updated " + d.fmtDate(b.updatedAt);
    var author = b.author ? esc(b.author.fullName) : "Former member";
    return (
      '<article class="blog-item" data-id="' + esc(b._id) + '" data-title="' + esc(b.title) + '">' +
      '<div class="blog-item__cover">' + (b.imageSrc ? '<img src="' + esc(A.imageUrl(b.imageSrc)) + '" alt="" loading="lazy" />' : "") +
      '<span class="badge badge--' + esc(b.status) + '">' + esc(STATUS[b.status] || b.status) + "</span></div>" +
      '<div class="blog-item__body"><h3>' + esc(b.title) + "</h3>" +
      '<p class="blog-item__meta">' + (b.category ? esc(b.category) + " · " : "") + date + " · " + author + "</p>" +
      '<p class="blog-item__stats"><span>' + nf.format((b.stats && b.stats.totalViews) || 0) + ((b.stats && b.stats.totalViews) === 1 ? " view" : " views") + "</span><span>" + (b.readingTime || 1) + " min read</span></p>" +
      '<div class="row-actions">' + actions.join("") + "</div></div></article>"
    );
  }

  async function loadBlogs() {
    var d = D();
    $("blog-new").hidden = !d.hasPerm("blogs.create");
    document.querySelectorAll("#blog-tabs button").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-status") === blogState.status);
    });
    var q = new URLSearchParams({ page: blogState.page, limit: 12 });
    if (blogState.status) q.set("status", blogState.status);
    if (blogState.category) q.set("category", blogState.category);
    if (blogState.search) q.set("search", blogState.search);
    var list = $("blogs-list");
    list.classList.add("is-loading");
    try {
      var res = await A.request("GET", "/blogs/manage?" + q);
      list.innerHTML = res.blogs.length
        ? res.blogs.map(blogCard).join("")
        : '<div class="empty empty--big"><strong>No blogs here yet.</strong>' + (d.hasPerm("blogs.create") ? '<a class="btn btn--primary btn--sm" href="blog-editor.html">Write your first blog</a>' : "") + "</div>";
      d.pager($("blogs-pager"), res, function (p) {
        blogState.page = p;
        loadBlogs();
      });
    } catch (err) {
      d.toast(err.message, true);
    } finally {
      list.classList.remove("is-loading");
    }
  }

  async function onBlogClick(e) {
    if (!e.target.closest("[data-del-blog]")) return;
    var item = e.target.closest("[data-id]");
    var title = item.getAttribute("data-title");
    var d = D();
    if (!(await d.confirmDialog("Delete “" + title + "”?", "The blog, its cover image and its view statistics will be permanently deleted.", "Delete"))) return;
    try {
      var res = await A.request("DELETE", "/blogs/" + item.getAttribute("data-id"));
      d.toast(res.message);
      loadBlogs();
    } catch (err) {
      d.toast(err.message, true);
    }
  }

  /* ================================================================ */
  /* Analytics                                                         */
  /* ================================================================ */
  var blogOptionsLoaded = false;
  async function loadBlogOptions() {
    if (blogOptionsLoaded) return;
    blogOptionsLoaded = true;
    try {
      var res = await A.request("GET", "/blogs/manage?limit=50&status=published");
      var sel = $("ba-blog");
      res.blogs.forEach(function (b) {
        var o = document.createElement("option");
        o.value = b._id;
        o.textContent = b.title;
        sel.appendChild(o);
      });
    } catch (err) {
      blogOptionsLoaded = false;
    }
  }

  async function loadAnalytics() {
    loadBlogOptions();
    document.querySelectorAll("#ba-range button").forEach(function (b) {
      b.classList.toggle("is-active", Number(b.getAttribute("data-days")) === baState.days);
    });
    var body = $("ba-body");
    body.classList.add("is-refreshing"); // keep the previous render while loading
    try {
      var q = new URLSearchParams({ days: baState.days });
      if (baState.blog) q.set("blog", baState.blog);
      var res = await A.request("GET", "/blogs/analytics?" + q);
      lastAnalytics = res;
      renderAnalytics(res, REPORT_IDS);
    } catch (err) {
      D().toast(err.message, true);
    } finally {
      body.classList.remove("is-refreshing");
    }
  }

  function fmtDay(key, opts) {
    var p = key.split("-");
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).toLocaleDateString("en-IN", Object.assign({ timeZone: "UTC" }, opts || { day: "numeric", month: "short" }));
  }

  /* ---------- overview: compact analytics grid ---------- */
  async function loadOverviewAnalytics() {
    if (!D().hasFeature("analytics")) return;
    if (!ovState.bound) {
      ovState.bound = true;
      $("ov-range").addEventListener("click", function (e) {
        var b = e.target.closest("[data-days]");
        if (!b) return;
        ovState.days = Number(b.getAttribute("data-days"));
        loadOverviewAnalytics();
      });
      bindResize();
    }
    document.querySelectorAll("#ov-range button").forEach(function (b) {
      b.classList.toggle("is-active", Number(b.getAttribute("data-days")) === ovState.days);
    });
    var box = $("ov-bento");
    box.classList.add("is-refreshing");
    try {
      var res = await A.request("GET", "/blogs/analytics?" + new URLSearchParams({ days: ovState.days }));
      ovState.last = res;
      $("ov-range-label").textContent = fmtDay(res.range.from) + " – " + fmtDay(res.range.to) + " · last " + ovState.days + " days";
      renderAnalytics(res, OVERVIEW_IDS);
    } catch (err) {
      D().toast(err.message, true);
    } finally {
      box.classList.remove("is-refreshing");
    }
  }

  function renderAnalytics(res, ids) {
    $(ids.views).textContent = nf.format(res.totals.totalViews);
    $(ids.unique).textContent = nf.format(res.totals.uniqueViews);
    $(ids.visitors).textContent = nf.format(res.totals.visitors);
    $(ids.alltime).textContent = nf.format(res.allTime.totalViews);
    if (ids.range) $(ids.range).textContent = fmtDay(res.range.from) + " – " + fmtDay(res.range.to);
    $(ids.blogcount).textContent = res.blogs.published + " published · " + res.blogs.draft + " draft" + (res.blogs.draft === 1 ? "" : "s");

    renderChart($(ids.chart), res.series);

    if (ids.table) $(ids.table).innerHTML = res.series
      .slice()
      .reverse()
      .map(function (d) {
        return "<tr><td>" + esc(fmtDay(d.date, { day: "numeric", month: "short", year: "numeric" })) + "</td><td>" + nf.format(d.totalViews) + "</td><td>" + nf.format(d.uniqueViews) + "</td></tr>";
      })
      .join("");

    var topBlogs = ids.topLimit ? res.topBlogs.slice(0, ids.topLimit) : res.topBlogs;
    var maxTop = topBlogs.reduce(function (m, b) {
      return Math.max(m, b.totalViews);
    }, 0);
    $(ids.top).innerHTML = topBlogs.length
      ? topBlogs
          .map(function (b) {
            var pct = maxTop ? Math.max(2, (b.totalViews / maxTop) * 100) : 0;
            return (
              '<li><a href="' + esc(A.blogUrl(b.blogSlug, b.status !== "published")) + '" target="_blank" rel="noopener" title="' + esc(b.title) + '">' +
              esc(b.title || "Untitled") + "</a>" +
              '<div class="hbar"><span style="width:' + pct.toFixed(1) + '%"></span></div>' +
              '<p><strong>' + nf.format(b.totalViews) + "</strong> views · " + nf.format(b.uniqueViews) + " unique</p></li>"
            );
          })
          .join("")
      : '<li class="empty">No views in this period yet.</li>';

    var DEVICE = { desktop: "Desktop", mobile: "Mobile", tablet: "Tablet", bot: "Bots", unknown: "Unknown" };
    var totalSessions = res.devices.reduce(function (a, d) {
      return a + d.sessions;
    }, 0);
    $(ids.devices).innerHTML = res.devices.length
      ? res.devices
          .map(function (d) {
            var pct = totalSessions ? (d.sessions / totalSessions) * 100 : 0;
            return (
              '<li><div class="bar-list__label"><span>' + esc(DEVICE[d.device] || d.device) + "</span><strong>" + Math.round(pct) + "%</strong></div>" +
              '<div class="hbar"><span style="width:' + Math.max(2, pct).toFixed(1) + '%"></span></div><small>' + nf.format(d.sessions) + " reader" + (d.sessions === 1 ? "" : "s") + "</small></li>"
            );
          })
          .join("")
      : '<li class="empty">No readers in this period yet.</li>';
  }

  /* ---------- line chart (SVG): total + unique views per day, crosshair tooltip ---------- */
  var SERIES = [
    { key: "totalViews", label: "Views", color: "#2f7a4a", dash: "" },
    { key: "uniqueViews", label: "Unique views", color: "#b08a2e", dash: "6 4" },
  ];

  function niceMax(v) {
    if (v <= 4) return 4;
    var pow = Math.pow(10, Math.floor(Math.log10(v)));
    var steps = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < steps.length; i++) if (steps[i] * pow >= v) return steps[i] * pow;
    return 10 * pow;
  }

  function renderChart(el, data) {
    var W = el.clientWidth || 600;
    var H = Number(el.getAttribute("data-height")) || (W < 480 ? 220 : 280);
    var m = { t: 16, r: 16, b: 28, l: 40 };
    var iw = W - m.l - m.r;
    var ih = H - m.t - m.b;
    var max = niceMax(
      data.reduce(function (a, d) {
        return Math.max(a, d.totalViews);
      }, 0)
    );
    var n = data.length;
    var x = function (i) {
      return m.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    };
    var y = function (v) {
      return m.t + ih - (v / max) * ih;
    };

    var svg = '<svg viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Views per day line chart">';
    // grid + y labels (4 steps)
    for (var g = 0; g <= 4; g++) {
      var gv = (max / 4) * g;
      var gy = y(gv);
      svg += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + gy + '" y2="' + gy + '" class="chart__grid' + (g === 0 ? " chart__base" : "") + '"/>';
      svg += '<text x="' + (m.l - 8) + '" y="' + (gy + 4) + '" class="chart__axis" text-anchor="end">' + nf.format(Math.round(gv)) + "</text>";
    }
    // x labels: ~6 evenly spaced
    var every = Math.max(1, Math.ceil(n / (W < 480 ? 4 : 7)));
    for (var i = 0; i < n; i += every) {
      svg += '<text x="' + x(i) + '" y="' + (H - 8) + '" class="chart__axis" text-anchor="middle">' + esc(fmtDay(data[i].date)) + "</text>";
    }
    // lines (unique first so total sits on top)
    SERIES.slice()
      .reverse()
      .forEach(function (s) {
        var d = data
          .map(function (p, i) {
            return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p[s.key]).toFixed(1);
          })
          .join(" ");
        svg += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"' + (s.dash ? ' stroke-dasharray="' + s.dash + '"' : "") + "/>";
      });
    // last-value direct labels
    var last = data[n - 1];
    svg += '<g class="chart__hover" hidden><line class="chart__cross" y1="' + m.t + '" y2="' + (m.t + ih) + '"/>';
    SERIES.forEach(function (s) {
      svg += '<circle r="5" fill="' + s.color + '" stroke="#fff" stroke-width="2" data-dot="' + s.key + '"/>';
    });
    svg += "</g>";
    svg += '<rect x="' + m.l + '" y="' + m.t + '" width="' + iw + '" height="' + ih + '" fill="transparent" class="chart__hit" tabindex="0" aria-label="Chart: use arrow keys to read each day"/>';
    svg += "</svg>";
    el.innerHTML = svg;
    el.setAttribute("data-last", last ? nf.format(last.totalViews) : "");

    var root = el.querySelector("svg");
    var hover = root.querySelector(".chart__hover");
    var cross = root.querySelector(".chart__cross");
    var hit = root.querySelector(".chart__hit");
    var tip = $("chart-tip");
    var active = -1;

    function showAt(i, clientX, clientY) {
      active = Math.max(0, Math.min(n - 1, i));
      var p = data[active];
      var cx = x(active);
      hover.hidden = false;
      cross.setAttribute("x1", cx);
      cross.setAttribute("x2", cx);
      SERIES.forEach(function (s) {
        var c = root.querySelector('[data-dot="' + s.key + '"]');
        c.setAttribute("cx", cx);
        c.setAttribute("cy", y(p[s.key]));
      });
      tip.textContent = "";
      var head = document.createElement("div");
      head.className = "chart-tip__date";
      head.textContent = fmtDay(p.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
      tip.appendChild(head);
      SERIES.forEach(function (s) {
        var row = document.createElement("div");
        row.className = "chart-tip__row";
        var key = document.createElement("i");
        key.style.borderTop = "2px " + (s.dash ? "dashed " : "solid ") + s.color;
        var val = document.createElement("strong");
        val.textContent = nf.format(p[s.key]);
        var lab = document.createElement("span");
        lab.textContent = s.label;
        row.appendChild(key);
        row.appendChild(val);
        row.appendChild(lab);
        tip.appendChild(row);
      });
      tip.hidden = false;
      var r = root.getBoundingClientRect();
      var scale = r.width / W;
      var px = clientX != null ? clientX : r.left + cx * scale;
      var py = clientY != null ? clientY : r.top + m.t * scale;
      var tw = tip.offsetWidth;
      var left = px + 14 + tw > window.innerWidth - 8 ? px - tw - 14 : px + 14;
      tip.style.left = Math.max(8, left) + "px";
      tip.style.top = Math.max(8, py - tip.offsetHeight - 12) + "px";
    }
    function hide() {
      hover.hidden = true;
      tip.hidden = true;
    }
    function indexAt(clientX) {
      var r = root.getBoundingClientRect();
      var px = ((clientX - r.left) / r.width) * W;
      return n === 1 ? 0 : Math.round(((px - m.l) / iw) * (n - 1));
    }
    hit.addEventListener("pointermove", function (e) {
      showAt(indexAt(e.clientX), e.clientX, e.clientY);
    });
    hit.addEventListener("pointerdown", function (e) {
      showAt(indexAt(e.clientX), e.clientX, e.clientY);
    });
    hit.addEventListener("pointerleave", hide);
    hit.addEventListener("blur", hide);
    hit.addEventListener("focus", function () {
      showAt(active < 0 ? n - 1 : active);
    });
    hit.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        showAt((active < 0 ? n - 1 : active) + (e.key === "ArrowLeft" ? -1 : 1));
      } else if (e.key === "Escape") hide();
    });
  }

  /* ================================================================ */
  function bind() {
    bound = true;
    $("blogs-list").addEventListener("click", onBlogClick);
    $("blog-tabs").addEventListener("click", function (e) {
      var b = e.target.closest("[data-status]");
      if (!b) return;
      blogState.status = b.getAttribute("data-status");
      blogState.page = 1;
      loadBlogs();
    });
    $("blog-category").addEventListener("change", function () {
      blogState.category = this.value;
      blogState.page = 1;
      loadBlogs();
    });
    var t;
    $("blog-search").addEventListener("input", function (e) {
      clearTimeout(t);
      t = setTimeout(function () {
        blogState.search = e.target.value.trim();
        blogState.page = 1;
        loadBlogs();
      }, 300);
    });

    $("ba-range").addEventListener("click", function (e) {
      var b = e.target.closest("[data-days]");
      if (!b) return;
      baState.days = Number(b.getAttribute("data-days"));
      loadAnalytics();
    });
    $("ba-blog").addEventListener("change", function (e) {
      baState.blog = e.target.value;
      loadAnalytics();
    });
    bindResize();
  }

  var resizeBound = false;
  function bindResize() {
    if (resizeBound) return;
    resizeBound = true;
    var rt;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(function () {
        var view = location.hash.slice(1) || "overview";
        if (lastAnalytics && view === "blog-analytics") renderChart($("ba-chart"), lastAnalytics.series);
        if (ovState.last && view === "overview") renderChart($("ov-chart"), ovState.last.series);
      }, 150);
    });
  }

  window.VedvanBlogsDash = { show: show, overview: loadOverviewAnalytics };
})();
