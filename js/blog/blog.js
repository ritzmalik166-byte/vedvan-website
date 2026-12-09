/* One article at <domain>/<slug>.html (vercel.json and dev-server.mjs serve blog.html for it).
   Opening a published article records a view. */
(function () {
  var B = window.VedvanBlog;
  var A = window.VedvanAuth;
  var esc = B.esc;
  var $ = function (id) {
    return document.getElementById(id);
  };

  var params = new URLSearchParams(location.search);
  var pathMatch = location.pathname.match(/^\/([a-z0-9]+(?:-[a-z0-9]+)*)(\.html)?\/?$/i);
  var slug = (params.get("slug") || (pathMatch && pathMatch[1] !== "blog" && pathMatch[1]) || "").toLowerCase();
  // Old links (blog.html?slug=… or /<slug>) show the address <domain>/<slug>.html
  if (slug && (params.get("slug") || !(pathMatch && pathMatch[2]))) {
    params.delete("slug");
    var rest = params.toString();
    history.replaceState(null, "", "/" + encodeURIComponent(slug) + ".html" + (rest ? "?" + rest : "") + location.hash);
  }
  var preview = params.get("preview") === "1";

  /* ---------- safe HTML: the article is written in the editor, but never trust stored HTML ---------- */
  var VIDEO_HOSTS = /^https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com|player\.vimeo\.com)\//;
  function clean(html) {
    if (!window.DOMPurify) {
      var div = document.createElement("div");
      div.textContent = html.replace(/<[^>]*>/g, " ");
      return "<p>" + div.innerHTML + "</p>";
    }
    DOMPurify.removeAllHooks();
    DOMPurify.addHook("afterSanitizeAttributes", function (node) {
      if (node.tagName === "A" && node.getAttribute("href") && !/^(#|\/|mailto:|tel:)/.test(node.getAttribute("href"))) {
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      }
      if (node.tagName === "IMG") {
        node.setAttribute("loading", "lazy");
        node.setAttribute("decoding", "async");
      }
    });
    var frag = DOMPurify.sanitize(html, {
      ADD_TAGS: ["iframe"],
      ADD_ATTR: ["allow", "allowfullscreen", "frameborder", "target"],
      FORBID_TAGS: ["style", "form", "input", "button", "textarea"],
      RETURN_DOM_FRAGMENT: true,
    });
    // Embedded videos only from YouTube / Vimeo
    frag.querySelectorAll("iframe").forEach(function (f) {
      if (!VIDEO_HOSTS.test(f.getAttribute("src") || "")) f.remove();
      else f.setAttribute("loading", "lazy");
    });
    // Wide tables scroll sideways on small screens
    frag.querySelectorAll("table").forEach(function (t) {
      var wrap = document.createElement("div");
      wrap.className = "table-scroll";
      t.parentNode.insertBefore(wrap, t);
      wrap.appendChild(t);
    });
    var box = document.createElement("div");
    box.appendChild(frag);
    return box.innerHTML;
  }

  function setMeta(name, content, isProperty) {
    var sel = isProperty ? 'meta[property="' + name + '"]' : 'meta[name="' + name + '"]';
    var el = document.head.querySelector(sel);
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute(isProperty ? "property" : "name", name);
      document.head.appendChild(el);
    }
    el.setAttribute("content", content || "");
  }

  function notFound(message) {
    document.title = "Article not found | Vedvan";
    $("a-title").textContent = "This article isn’t here";
    $("a-meta").innerHTML = '<p style="color:var(--gold-soft);margin:0">' + esc(message || "It may have been moved or unpublished.") + "</p>";
    $("a-cover").hidden = true;
    $("a-content").innerHTML = '<p style="text-align:center"><a class="btn bubble-btn bubble-btn--cta" href="blogs.html">Browse all blogs</a></p>';
  }

  function showPageNotFound() {
    try {
      sessionStorage.setItem("vedvan:404", location.pathname + location.search + location.hash);
    } catch (e) {
      /* storage blocked: the 404 page just shows its own URL */
    }
    location.replace("/404.html");
  }

  async function load() {
    if (!slug) return showPageNotFound();
    var res;
    try {
      res = await B.get("/blogs/" + encodeURIComponent(slug) + (preview ? "?preview=1" : ""), { auth: true });
    } catch (err) {
      // No article at this URL: show the site's 404 page, keeping the URL (see js/not-found.js)
      if (err.status === 404 && !preview) return showPageNotFound();
      return notFound(err.status === 404 ? null : err.message);
    }
    render(res.blog);
    renderRelated(res.related || []);
    countView(res.blog);
  }

  /* ---------- views: one per browser session ----------
     sessionStorage lasts until the tab is closed, so reloads don't call the API again.
     The server also ignores the same visitor (id + IP) within 30 minutes. */
  function viewKey(b) {
    return "vedvan:viewed:" + b._id;
  }
  async function countView(b) {
    if (b.status !== "published" || preview) return;
    try {
      if (sessionStorage.getItem(viewKey(b))) return;
      sessionStorage.setItem(viewKey(b), String(Date.now()));
    } catch (e) {
      return; // storage blocked: don't risk counting every reload
    }
    try {
      var res = await fetch(B.API_BASE + "/blogs/" + encodeURIComponent(b.blogSlug) + "/view", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Session-Id": B.sessionId() },
        body: JSON.stringify({ referrer: document.referrer.slice(0, 300) }),
        keepalive: true,
      });
      if (!res.ok) throw new Error("view not counted");
      // Views are recorded for the admin dashboard only; they are not shown to readers.
    } catch (err) {
      sessionStorage.removeItem(viewKey(b)); // try again next time
    }
  }

  function render(b) {
    var url = new URL(A.blogUrl(b.blogSlug), location.href).href;
    $("canonical").href = url;
    document.title = (b.metaTitle || b.title) + " | Vedvan Blog";
    setMeta("description", b.metaDescription || b.excerpt);
    if (b.metaKeywords && b.metaKeywords.length) setMeta("keywords", b.metaKeywords.join(", "));
    setMeta("og:title", b.metaTitle || b.title, true);
    setMeta("og:description", b.metaDescription || b.excerpt, true);
    setMeta("og:image", B.imageUrl(b.imageSrc), true);
    setMeta("og:url", url, true);

    $("a-title").textContent = b.title;
    $("a-meta").innerHTML =
      B.authorHtml(b.author, b.publishedAt || b.updatedAt) +
      '<div class="meta-pills"><span>' + (b.readingTime || 1) + " min read</span></div>";
    $("a-cover").innerHTML = '<img src="' + esc(B.imageUrl(b.imageSrc)) + '" alt="' + esc(b.imageAlt || b.title) + '" fetchpriority="high" />';
    $("a-content").innerHTML = clean(b.content || "");

    $("a-keywords").innerHTML = (b.metaKeywords || [])
      .map(function (k) {
        return "<li>" + esc(k) + "</li>";
      })
      .join("");

    var a = b.author;
    if (a) {
      var card = $("a-author");
      card.innerHTML =
        B.dp(a) + '<div><small>Written by</small><h3>' + esc(B.authorName(a)) + "</h3>" + (a.userBio ? "<p>" + esc(a.userBio) + "</p>" : "<p>Part of the Vedvan team.</p>") + "</div>";
      card.hidden = false;
    }

    // share links
    var text = b.title + " | Vedvan";
    var enc = encodeURIComponent;
    $("sh-wa").href = "https://wa.me/?text=" + enc(text + " " + url);
    $("sh-x").href = "https://twitter.com/intent/tweet?text=" + enc(text) + "&url=" + enc(url);
    $("sh-in").href = "https://www.linkedin.com/sharing/share-offsite/?url=" + enc(url);
    $("sh-fb").href = "https://www.facebook.com/sharer/sharer.php?u=" + enc(url);
    $("sh-copy").addEventListener("click", function () {
      var done = function () {
        var el = $("copied");
        el.classList.add("is-visible");
        setTimeout(function () {
          el.classList.remove("is-visible");
        }, 1800);
      };
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        navigator.share({ title: text, url: url }).catch(function () {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(url).then(done);
      }
    });
    $("share").hidden = false;

    if (b.status !== "published") {
      var bar = document.createElement("div");
      bar.className = "preview-bar";
      bar.textContent = "Preview · this blog is " + b.status + " and not visible to visitors";
      document.body.appendChild(bar);
    }
  }

  function renderRelated(list) {
    if (!list.length) return;
    $("latest-list").innerHTML = list
      .map(function (b) {
        return (
          '<li><a class="latest-item" href="' + esc(B.blogUrl(b)) + '"><span class="latest-item__img"><img src="' + esc(B.imageUrl(b.imageSrc)) + '" alt="" loading="lazy" /></span>' +
          "<span><strong>" + esc(b.title) + '</strong><time datetime="' + esc(b.publishedAt) + '">' + esc(B.fmtDate(b.publishedAt)) + "</time></span></a></li>"
        );
      })
      .join("");
    $("latest").hidden = false;
  }

  /* ---------- enquiry form (validation + sending: js/enquiry.js) ---------- */
  var SUBMIT_LABEL = { "site-visit": "Request site visit", "private-presentation": "Request presentation", brochure: "Get the brochure" };
  function initEnquiry() {
    var form = $("enquiry-form");
    function syncType() {
      var t = form.querySelector("input[name=enquiryType]:checked").value;
      $("enq-submit").textContent = SUBMIT_LABEL[t];
      $("enq-date-field").hidden = t === "brochure";
    }
    form.addEventListener("change", function (e) {
      if (e.target.name === "enquiryType") syncType();
    });
    syncType();

    window.VedvanEnquiry.attach(form, {
      wrap: function (input) {
        return input.closest(".enq-field");
      },
      status: $("enq-msg"),
      button: $("enq-submit"),
      source: "blog:" + slug,
      onSuccess: function (message) {
        $("enq-done-text").textContent = message;
        form.hidden = true;
        $("enq-done").hidden = false;
      },
    });

    $("enq-again").addEventListener("click", function () {
      $("enq-done").hidden = true;
      form.hidden = false;
      form.elements.name.focus();
    });
  }

  /* ---------- reading progress ---------- */
  var bar = $("progress");
  function onScroll() {
    var article = $("a-content");
    var start = article.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.3;
    var end = start + article.offsetHeight;
    var p = Math.min(1, Math.max(0, (window.scrollY - start) / Math.max(1, end - start)));
    bar.style.transform = "scaleX(" + p.toFixed(4) + ")";
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);

  initEnquiry();
  load();
})();
