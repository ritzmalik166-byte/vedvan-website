/* blogs.html: published blogs, 10 per page, search by title, sort by date. State is kept in the URL (?q=&sort=&page=). */
(function () {
  var B = window.VedvanBlog;
  var $ = function (id) {
    return document.getElementById(id);
  };

  var params = new URLSearchParams(location.search);
  var state = {
    q: (params.get("q") || "").slice(0, 100),
    sort: params.get("sort") === "oldest" ? "oldest" : "newest",
    page: Math.max(1, parseInt(params.get("page"), 10) || 1),
  };
  var controller = null;

  function syncUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set("q", state.q);
    if (state.sort !== "newest") p.set("sort", state.sort);
    if (state.page > 1) p.set("page", state.page);
    var qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  }

  function skeletons(n) {
    var one =
      '<div class="post skeleton" aria-hidden="true"><div class="post__media"></div><div class="post__body">' +
      '<span class="sk" style="width:30%"></span><span class="sk" style="height:22px;width:90%"></span><span class="sk" style="width:100%"></span><span class="sk" style="width:70%"></span></div></div>';
    return new Array(n + 1).join(one);
  }

  async function load(scroll) {
    var grid = $("posts");
    if (!grid.children.length) grid.innerHTML = skeletons(6);
    grid.classList.add("is-loading");
    syncUrl();

    if (controller) controller.abort();
    controller = new AbortController();
    var q = new URLSearchParams({ page: state.page, sort: state.sort });
    if (state.q) q.set("search", state.q);

    try {
      var res = await B.get("/blogs?" + q, { signal: controller.signal });
      if (res.page > res.pages && res.total) {
        state.page = res.pages;
        return load(scroll);
      }
      render(res);
      if (scroll) $("results-note").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      if (err.name === "AbortError") return;
      grid.innerHTML =
        '<div class="state"><h2>We couldn’t load the blogs</h2><p>' + B.esc(err.message) + '</p><button class="btn" type="button" id="retry">Try again</button></div>';
      $("retry").addEventListener("click", function () {
        load();
      });
      $("pagination").innerHTML = "";
      $("results-note").textContent = "";
    } finally {
      grid.classList.remove("is-loading");
    }
  }

  function render(res) {
    var grid = $("posts");
    var note = $("results-note");
    if (!res.blogs.length) {
      grid.innerHTML = state.q
        ? '<div class="state"><h2>No articles match “' + B.esc(state.q) + '”</h2><p>Try a different word, or browse everything.</p><button class="btn" type="button" id="clear-search">Show all articles</button></div>'
        : '<div class="state"><h2>Stories are on their way</h2><p>Our first articles will appear here soon.</p><a class="btn" href="index.html">Back to home</a></div>';
      var c = $("clear-search");
      if (c) c.addEventListener("click", clearSearch);
      note.textContent = "";
      $("pagination").innerHTML = "";
      return;
    }

    var featureFirst = state.page === 1 && !state.q && state.sort === "newest";
    grid.innerHTML = res.blogs
      .map(function (b, i) {
        return B.postCard(b, { featured: featureFirst && i === 0, delay: Math.min(i, 6) * 60 });
      })
      .join("");

    var from = (res.page - 1) * res.limit + 1;
    var to = from + res.blogs.length - 1;
    note.textContent = state.q
      ? res.total + " article" + (res.total === 1 ? "" : "s") + " found for “" + state.q + "”"
      : "Showing " + from + "–" + to + " of " + res.total + " article" + (res.total === 1 ? "" : "s");

    renderPagination(res.page, res.pages);
  }

  function renderPagination(page, pages) {
    var nav = $("pagination");
    if (pages <= 1) {
      nav.innerHTML = "";
      return;
    }
    // 1 … 4 5 [6] 7 8 … 12
    var nums = [];
    for (var i = 1; i <= pages; i++) {
      if (i === 1 || i === pages || Math.abs(i - page) <= 1 || (page <= 3 && i <= 4) || (page >= pages - 2 && i >= pages - 3)) nums.push(i);
    }
    var html = '<button type="button" data-page="' + (page - 1) + '"' + (page <= 1 ? " disabled" : "") + ' aria-label="Previous page">←</button>';
    var prev = 0;
    nums.forEach(function (n) {
      if (n - prev > 1) html += '<span class="gap" aria-hidden="true">…</span>';
      html += '<button type="button" data-page="' + n + '"' + (n === page ? ' aria-current="page"' : "") + ' aria-label="Page ' + n + '">' + n + "</button>";
      prev = n;
    });
    html += '<button type="button" data-page="' + (page + 1) + '"' + (page >= pages ? " disabled" : "") + ' aria-label="Next page">→</button>';
    nav.innerHTML = html;
  }

  function clearSearch() {
    $("search").value = "";
    $("search-clear").hidden = true;
    state.q = "";
    state.page = 1;
    load();
  }

  /* ---------- events ---------- */
  var search = $("search");
  search.value = state.q;
  $("search-clear").hidden = !state.q;
  var timer;
  search.addEventListener("input", function () {
    $("search-clear").hidden = !search.value;
    clearTimeout(timer);
    timer = setTimeout(function () {
      var v = search.value.trim();
      if (v === state.q) return;
      state.q = v;
      state.page = 1;
      load();
    }, 350);
  });
  search.addEventListener("keydown", function (e) {
    if (e.key === "Escape") clearSearch();
  });
  $("search-clear").addEventListener("click", function () {
    clearSearch();
    search.focus();
  });

  document.querySelectorAll("[data-sort]").forEach(function (btn) {
    btn.setAttribute("aria-pressed", String(btn.getAttribute("data-sort") === state.sort));
    btn.addEventListener("click", function () {
      var s = btn.getAttribute("data-sort");
      if (s === state.sort) return;
      state.sort = s;
      state.page = 1;
      document.querySelectorAll("[data-sort]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b === btn));
      });
      load();
    });
  });

  $("pagination").addEventListener("click", function (e) {
    var b = e.target.closest("[data-page]");
    if (!b || b.disabled) return;
    state.page = Number(b.getAttribute("data-page"));
    load(true);
  });

  load();
})();
