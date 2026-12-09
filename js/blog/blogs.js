/* blogs.html: featured story (newest published blog) + "Latest stories" grid, 6 per page, filtered by category.
   State is kept in the URL (?category=&page=). API: GET /api/blogs, POST /api/newsletter. */
(function () {
  var B = window.VedvanBlog;
  var $ = function (id) {
    return document.getElementById(id);
  };
  var PER_PAGE = 6;
  var CATEGORIES = ["Wellness", "Architecture", "Nature", "Lifestyle", "Insights", "News & Updates"];

  var params = new URLSearchParams(location.search);
  var state = {
    category: CATEGORIES.indexOf(params.get("category")) >= 0 ? params.get("category") : "",
    page: Math.max(1, parseInt(params.get("page"), 10) || 1),
  };
  var featured = null; // the blog shown in "Featured story" (left out of the grid)
  var controller = null;

  /* ---------- formatting ---------- */
  function shortDate(v) {
    return v ? new Date(v).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
  }
  function longDate(v) {
    return v ? new Date(v).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }) : "";
  }
  function minRead(b) {
    return (b.readingTime || 1) + " min read";
  }

  /* ---------- Section 2: featured story ---------- */
  function renderFeatured(b) {
    var section = $("featured");
    if (!b) {
      section.hidden = true;
      return;
    }
    var url = B.blogUrl(b);
    var name = B.authorName(b.author);
    var dp =
      b.author && b.author.userProfileImage
        ? '<img src="' + B.esc(B.imageUrl(b.author.userProfileImage)) + '" alt="" loading="lazy" />'
        : B.esc(B.initials(name).charAt(0));
    var eyebrow = (b.category ? B.esc(b.category) + "&nbsp;&nbsp;·&nbsp;&nbsp;" : "") + B.esc(minRead(b));

    $("featured-inner").innerHTML =
      '<div class="featured__media">' +
      '<span class="featured__frame" aria-hidden="true"></span>' +
      '<a class="featured__img" href="' + url + '" tabindex="-1" aria-hidden="true">' +
      '<img src="' + B.esc(B.imageUrl(b.imageSrc)) + '" alt="' + B.esc(b.imageAlt || "") + '" width="600" height="580" fetchpriority="high" />' +
      '<span class="tag">FEATURED STORY</span></a></div>' +
      '<div class="featured__text">' +
      '<p class="eyebrow">' + eyebrow + "</p>" +
      '<h2 class="featured__title"><a href="' + url + '">' + B.esc(b.title) + "</a></h2>" +
      '<span class="featured__rule" aria-hidden="true"></span>' +
      (b.excerpt ? '<p class="featured__excerpt">' + B.esc(b.excerpt) + "</p>" : "") +
      '<div class="byline"><span class="byline__dp" aria-hidden="true">' + dp + "</span>" +
      '<span class="byline__name">' + B.esc(name) + "</span>" +
      (b.publishedAt ? '<span class="byline__dot" aria-hidden="true">·</span><time datetime="' + B.esc(b.publishedAt) + '">' + B.esc(longDate(b.publishedAt)) + "</time>" : "") +
      "</div>" +
      '<a class="btn-gold bubble-btn bubble-btn--cta btn-gold--dark featured__btn" href="' + url + '">Read the story</a>' +
      "</div>";
  }

  /* ---------- Section 3: cards ---------- */
  function card(b, i) {
    var meta = [];
    if (b.category) meta.push('<span class="meta__cat">' + B.esc(b.category) + "</span>");
    if (b.publishedAt) meta.push('<time datetime="' + B.esc(b.publishedAt) + '">' + B.esc(shortDate(b.publishedAt)) + "</time>");
    meta.push("<span>" + B.esc(minRead(b)) + "</span>");
    return (
      '<a class="story" href="' + B.blogUrl(b) + '" style="animation-delay:' + Math.min(i, 5) * 70 + 'ms">' +
      '<div class="story__media"><img src="' + B.esc(B.imageUrl(b.imageSrc)) + '" alt="' + B.esc(b.imageAlt || "") + '" width="405" height="270" loading="lazy" /></div>' +
      '<div class="story__body">' +
      '<p class="meta">' + meta.join('<span class="meta__dot" aria-hidden="true"></span>') + "</p>" +
      '<h3 class="story__title">' + B.esc(b.title) + "</h3>" +
      (b.excerpt ? '<p class="story__excerpt">' + B.esc(b.excerpt) + "</p>" : "") +
      '<div class="story__foot"><span class="more">Read more <i aria-hidden="true">→</i></span></div>' +
      "</div></a>"
    );
  }

  function skeletons(n) {
    var one =
      '<div class="story skeleton" aria-hidden="true"><div class="story__media"></div><div class="story__body">' +
      '<span class="sk" style="width:45%"></span><span class="sk sk--title" style="margin-top:8px"></span>' +
      '<span class="sk" style="width:100%;margin-top:8px"></span><span class="sk" style="width:70%"></span></div></div>';
    return new Array(n + 1).join(one);
  }

  function syncUrl() {
    var p = new URLSearchParams();
    if (state.category) p.set("category", state.category);
    if (state.page > 1) p.set("page", state.page);
    var qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
  }

  function syncChips() {
    document.querySelectorAll("#chips [data-category]").forEach(function (chip) {
      chip.setAttribute("aria-pressed", String(chip.getAttribute("data-category") === state.category));
    });
  }

  async function loadGrid(scroll) {
    var grid = $("posts");
    if (!grid.children.length) grid.innerHTML = skeletons(PER_PAGE);
    grid.classList.add("is-loading");
    syncUrl();
    syncChips();

    if (controller) controller.abort();
    controller = new AbortController();
    var q = new URLSearchParams({ page: state.page, limit: PER_PAGE, sort: "newest" });
    if (state.category) q.set("category", state.category);
    // The featured story is left out of "All stories" only: in a category it must still be listed
    if (featured && !state.category) q.set("exclude", featured._id);

    try {
      var res = await B.get("/blogs?" + q, { signal: controller.signal });
      if (res.page > res.pages && res.total) {
        state.page = res.pages;
        return loadGrid(scroll);
      }
      // Older API versions ignore ?category=: filter here too so the chips always work
      if (state.category && res.blogs.some(function (b) { return b.category !== state.category; })) {
        res.blogs = res.blogs.filter(function (b) {
          return b.category === state.category;
        });
        res.total = res.blogs.length;
        res.pages = 1;
        res.page = 1;
      }
      renderGrid(res);
      if (scroll) $("chips").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      if (err.name === "AbortError") return;
      grid.innerHTML =
        '<div class="state"><h3>We couldn’t load the stories</h3><p>' + B.esc(err.message) + '</p><button class="btn-gold bubble-btn bubble-btn--cta btn-gold--dark" type="button" id="retry">Try again</button></div>';
      $("retry").addEventListener("click", function () {
        loadGrid();
      });
      $("pagination").innerHTML = "";
      $("results-note").textContent = "";
    } finally {
      grid.classList.remove("is-loading");
    }
  }

  function renderGrid(res) {
    var grid = $("posts");
    if (!res.blogs.length) {
      grid.innerHTML = state.category
        ? '<div class="state"><h3>No ' + B.esc(state.category) + ' stories yet</h3><p>New stories in this category will appear here soon.</p><button class="btn-gold bubble-btn bubble-btn--cta btn-gold--dark" type="button" id="show-all">Show all stories</button></div>'
        : '<div class="state"><h3>More stories are on their way</h3><p>New articles will appear here soon.</p></div>';
      var all = $("show-all");
      if (all) all.addEventListener("click", function () {
        setCategory("");
      });
      $("pagination").innerHTML = "";
      $("results-note").textContent = "No stories found";
      return;
    }
    grid.innerHTML = res.blogs.map(card).join("");
    $("results-note").textContent = "Page " + res.page + " of " + res.pages + ", " + res.total + " " + (res.total === 1 ? "story" : "stories");
    renderPagination(res.page, res.pages);
  }

  /* ← PREVIOUS  [1] 2 3 … 8  NEXT → */
  function renderPagination(page, pages) {
    var nav = $("pagination");
    if (pages <= 1) {
      nav.innerHTML = "";
      return;
    }
    var nums = [];
    for (var i = 1; i <= pages; i++) {
      if (i === 1 || i === pages || Math.abs(i - page) <= 1 || (page <= 3 && i <= 3) || (page >= pages - 2 && i >= pages - 2)) nums.push(i);
    }
    var html =
      '<button type="button" class="pager__step pager__step--prev" data-page="' + (page - 1) + '"' + (page <= 1 ? " disabled" : "") +
      ' aria-label="Previous page"><i aria-hidden="true">←</i><span>Previous</span></button>';
    var prev = 0;
    nums.forEach(function (n) {
      if (n - prev > 1) html += '<span class="pager__gap" aria-hidden="true">…</span>';
      html += '<button type="button" class="pager__num" data-page="' + n + '"' + (n === page ? ' aria-current="page"' : "") + ' aria-label="Page ' + n + '">' + n + "</button>";
      prev = n;
    });
    html +=
      '<button type="button" class="pager__step pager__step--next" data-page="' + (page + 1) + '"' + (page >= pages ? " disabled" : "") +
      ' aria-label="Next page"><span>Next</span><i aria-hidden="true">→</i></button>';
    nav.innerHTML = html;
  }

  function setCategory(c) {
    if (c === state.category) return;
    state.category = c;
    state.page = 1;
    loadGrid();
  }

  /* ---------- events ---------- */
  $("chips").addEventListener("click", function (e) {
    var chip = e.target.closest("[data-category]");
    if (chip) setCategory(chip.getAttribute("data-category"));
  });
  $("pagination").addEventListener("click", function (e) {
    var b = e.target.closest("[data-page]");
    if (!b || b.disabled || b.getAttribute("aria-current")) return;
    state.page = Number(b.getAttribute("data-page"));
    loadGrid(true);
  });

  /* ---------- keep GSAP ScrollTrigger in step with the page height ----------
     The skeleton grid is tall; once the real stories (or an empty / error state) replace it the page
     usually gets shorter. ScrollTrigger measured the footer's reveal point against the tall page, so
     that point could end up below the bottom of the page and the footer stayed invisible.
     Re-measure (debounced) whenever the page height changes. */
  (function watchPageHeight() {
    if (typeof ResizeObserver !== "function") return;
    var timer = null;
    var lastH = 0;
    new ResizeObserver(function () {
      var h = document.documentElement.scrollHeight;
      if (h === lastH) return;
      lastH = h;
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (window.ScrollTrigger) window.ScrollTrigger.refresh();
      }, 150);
    }).observe(document.body);
  })();

  /* ---------- start: featured first (so the grid can leave it out), then the grid ---------- */
  (async function start() {
    syncChips();
    $("posts").innerHTML = skeletons(PER_PAGE);
    try {
      var res = await B.get("/blogs?limit=1&sort=newest");
      featured = res.blogs[0] || null;
      renderFeatured(featured);
    } catch (err) {
      renderFeatured(null); // the grid below shows the error and a retry button
    }
    loadGrid();
  })();

  /* ---------- Section 4: newsletter ---------- */
  var EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/; // same rule as the API
  var form = $("subscribe");
  var input = $("nl-email");
  var msg = $("nl-msg");
  var submit = $("nl-submit");
  var NOTE = msg.textContent;

  function say(text, kind) {
    msg.textContent = text;
    msg.classList.toggle("is-error", kind === "error");
    msg.classList.toggle("is-done", kind === "done");
  }
  input.addEventListener("input", function () {
    if (input.getAttribute("aria-invalid")) {
      input.removeAttribute("aria-invalid");
      say(NOTE);
    }
  });
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    var email = input.value.trim().toLowerCase();
    if (!email || !EMAIL_RE.test(email) || email.indexOf("..") >= 0) {
      input.setAttribute("aria-invalid", "true");
      say(email ? "Please enter a valid email address" : "Please enter your email", "error");
      input.focus();
      return;
    }
    submit.disabled = true;
    submit.textContent = "Subscribing…";
    try {
      var res = await fetch(B.API_BASE + "/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email, source: "blog", website: form.elements.website.value }),
      });
      var data = {};
      try {
        data = await res.json();
      } catch (err) {
        /* empty */
      }
      if (!res.ok) throw new Error(data.message || "Something went wrong (" + res.status + ")");
      form.reset();
      say("Thank you for subscribing. Our next letter will reach you soon.", "done");
    } catch (err) {
      say(err.message === "Failed to fetch" ? "We couldn’t reach the server. Please try again." : err.message, "error");
    } finally {
      submit.disabled = false;
      submit.textContent = "Subscribe";
    }
  });
})();
