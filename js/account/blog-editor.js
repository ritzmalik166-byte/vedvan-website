/* Blog editor: create (no ?id) or edit (?id=<blog id>) a blog with Quill. */
(function () {
  var A = window.VedvanAuth;
  var $ = function (id) {
    return document.getElementById(id);
  };
  if (!A.getToken()) return A.go("login");

  var blogId = new URLSearchParams(location.search).get("id");
  var me = null;
  var blog = null; // saved version
  var quill = null;
  var coverFile = null; // new cover waiting to be uploaded
  var keywords = [];
  var slugTouched = false;
  var dirty = false;
  var saving = false;

  var MAX_MB = 5;
  var FIELDS = ["title", "slug", "excerpt", "category", "imageAlt", "metaTitle", "metaDescription", "status"];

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
  function confirmDialog(title, text, okLabel) {
    return new Promise(function (resolve) {
      var dlg = $("confirm-dialog");
      $("confirm-title").textContent = title;
      $("confirm-text").textContent = text;
      $("confirm-ok").textContent = okLabel || "Confirm";
      dlg.returnValue = "";
      dlg.addEventListener("close", function () { resolve(dlg.returnValue === "ok"); }, { once: true });
      dlg.showModal();
    });
  }
  function hasPerm(key) {
    // me.access comes from the backend (admins: every permission)
    return ((me.access && me.access.permissions) || []).indexOf(key) !== -1;
  }
  function slugify(s) {
    return String(s || "")
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }
  function setState(state, text) {
    var el = $("save-state");
    el.setAttribute("data-state", state);
    el.textContent = text;
  }
  function markDirty() {
    if (!dirty) {
      dirty = true;
      setState("dirty", "Unsaved changes");
    }
  }
  function autosize(t) {
    t.style.height = "auto";
    t.style.height = t.scrollHeight + "px";
  }
  function fmtDate(v) {
    return v ? new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "";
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

    var need = blogId ? "blogs.edit" : "blogs.create";
    if (!hasPerm(need)) {
      $("loader").innerHTML = "";
      $("loader").append("You don't have permission to " + (blogId ? "edit" : "create") + " blogs (" + need + "). Ask an admin for access. ");
      var back = document.createElement("a");
      back.href = "index.html#blogs";
      back.textContent = "Back to the dashboard";
      $("loader").append(back);
      return;
    }

    setupQuill();

    if (blogId) {
      try {
        blog = (await A.request("GET", "/blogs/manage/" + encodeURIComponent(blogId))).blog;
      } catch (err) {
        $("loader").textContent = err.message;
        return;
      }
      fill(blog);
    } else {
      $("byline").textContent = "By " + me.fullName;
    }

    applyPermissions();
    bind();
    updateCounts();
    updateSerp();
    $("loader").hidden = true;
    $("app").hidden = false;
    autosize($("title"));
    if (!blogId) $("title").focus();
  }

  /* ---------------- Quill ---------------- */
  function setupQuill() {
    quill = new window.Quill("#editor", {
      theme: "snow",
      placeholder: "Tell your story…",
      modules: {
        toolbar: {
          container: [
            [{ header: [2, 3, 4, false] }],
            ["bold", "italic", "underline", "strike"],
            [{ color: [] }, { background: [] }],
            [{ list: "ordered" }, { list: "bullet" }, { indent: "-1" }, { indent: "+1" }],
            [{ align: [] }],
            ["blockquote", "code-block"],
            ["link", "image", "video"],
            ["clean"],
          ],
          handlers: { image: pickInlineImage },
        },
        history: { delay: 1000, maxStack: 200, userOnly: true },
      },
    });
    quill.on("text-change", function (_d, _o, source) {
      updateCounts();
      if (source === "user") markDirty();
    });
    // Paste / drop images: upload them instead of embedding huge base64 strings
    quill.root.addEventListener("drop", onEditorDrop, true);
    quill.root.addEventListener("paste", onEditorPaste, true);
  }

  function pickInlineImage() {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp,image/gif,image/avif";
    input.onchange = function () {
      if (input.files[0]) uploadInline(input.files[0]);
    };
    input.click();
  }
  function onEditorDrop(e) {
    var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file && /^image\//.test(file.type)) {
      e.preventDefault();
      e.stopPropagation();
      uploadInline(file);
    }
  }
  function onEditorPaste(e) {
    var items = (e.clipboardData && e.clipboardData.files) || [];
    if (items.length && /^image\//.test(items[0].type)) {
      e.preventDefault();
      e.stopPropagation();
      uploadInline(items[0]);
    }
  }
  async function uploadInline(file) {
    if (file.size > MAX_MB * 1024 * 1024) return toast("Image is too large (max " + MAX_MB + " MB)", true);
    var range = quill.getSelection(true);
    var fd = new FormData();
    fd.append("images", file);
    fd.append("category", "blog");
    fd.append("alt", ($("title").value || "Blog image").slice(0, 200));
    setState("saving", "Uploading image…");
    try {
      var res = await A.request("POST", "/images", fd);
      var url = res.images[0].url;
      quill.insertEmbed(range ? range.index : quill.getLength(), "image", url, "user");
      quill.setSelection((range ? range.index : quill.getLength()) + 1, 0, "silent");
      setState("dirty", "Unsaved changes");
      dirty = true;
    } catch (err) {
      setState(dirty ? "dirty" : "idle", dirty ? "Unsaved changes" : "");
      toast(err.message, true);
    }
  }

  function getContent() {
    // Semantic HTML (real <ul>/<ol>); Quill 2 turns spaces into &nbsp;, which stops lines from wrapping
    return quill.getSemanticHTML().replace(/&nbsp;/g, " ");
  }
  function isContentEmpty() {
    return !quill.getText().trim() && !quill.root.querySelector("img, iframe");
  }

  /* ---------------- fill / read the form ---------------- */
  function fill(b) {
    $("ed-heading").textContent = "Edit blog";
    document.title = b.title + " | Blog editor | Vedvan";
    $("title").value = b.title || "";
    $("slug").value = b.blogSlug || "";
    slugTouched = true;
    $("excerpt").value = b.excerpt || "";
    $("category").value = b.category || "";
    $("imageAlt").value = b.imageAlt || "";
    $("metaTitle").value = b.metaTitle && b.metaTitle !== b.title.slice(0, 70) ? b.metaTitle : "";
    $("metaDescription").value = b.metaDescription && b.metaDescription !== (b.excerpt || "").slice(0, 170) ? b.metaDescription : "";
    $("status").value = b.status;
    keywords = (b.metaKeywords || []).slice();
    renderKeywords();
    showCover(A.imageUrl(b.imageSrc));
    quill.setContents([], "silent");
    quill.clipboard.dangerouslyPasteHTML(0, b.content || "", "silent");
    quill.history.clear();
    var author = b.author ? b.author.fullName : "Former member";
    $("byline").textContent = "By " + author + (b.publishedAt ? " · Published " + fmtDate(b.publishedAt) : "") + " · " + ((b.stats && b.stats.totalViews) || 0) + " views";
    $("btn-preview").hidden = false;
    $("btn-preview").href = A.blogUrl(b.blogSlug, b.status !== "published");
    $("danger-zone").hidden = !hasPerm("blogs.delete");
    $("excerpt-count").textContent = $("excerpt").value.length;
    $("mt-count").textContent = $("metaTitle").value.length;
    $("md-count").textContent = $("metaDescription").value.length;
    autosize($("title"));
    updateSerp();
    dirty = false;
    setState("saved", "Saved " + new Date(b.updatedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }));
    updateButtons();
  }

  function applyPermissions() {
    var canPublish = hasPerm("blogs.publish");
    $("status").disabled = !canPublish;
    $("status-hint").textContent = canPublish
      ? ""
      : "You can save drafts. An admin or a team member with publish permission will publish it.";
    updateButtons();
  }

  function updateButtons() {
    var canPublish = hasPerm("blogs.publish");
    var current = blog ? blog.status : "draft";
    var chosen = $("status").value;
    var pub = $("btn-publish");
    var save = $("btn-save");
    if (!canPublish) {
      pub.hidden = true;
      save.textContent = current === "published" ? "Update" : "Save draft";
      save.className = "btn btn--gold btn--sm";
      return;
    }
    if (current === "published" && chosen === "published") {
      pub.hidden = true;
      save.textContent = "Update";
      save.className = "btn btn--gold btn--sm";
    } else if (chosen === "published") {
      pub.hidden = true;
      save.textContent = "Publish";
      save.className = "btn btn--gold btn--sm";
    } else {
      pub.hidden = chosen !== "draft";
      save.textContent = chosen === "archived" ? "Save as archived" : current === "published" ? "Unpublish & save" : "Save draft";
      save.className = "btn btn--ghost-light btn--sm";
    }
  }

  /* ---------------- cover ---------------- */
  function showCover(src) {
    var img = $("cover-img");
    if (src) {
      img.src = src;
      img.hidden = false;
      $("cover-empty").hidden = true;
      $("cover-change").hidden = false;
      $("cover-drop").classList.add("has-image");
    } else {
      img.hidden = true;
      $("cover-empty").hidden = false;
      $("cover-change").hidden = true;
      $("cover-drop").classList.remove("has-image");
    }
  }
  var coverPreviewUrl = null;
  function setCover(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)) return toast("Please choose a JPG, PNG, WebP, GIF or AVIF image", true);
    if (file.size > MAX_MB * 1024 * 1024) return toast("Cover image is too large (max " + MAX_MB + " MB)", true);
    coverFile = file;
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    coverPreviewUrl = URL.createObjectURL(file);
    showCover(coverPreviewUrl);
    if (!$("imageAlt").value.trim()) $("imageAlt").placeholder = "Describe the image, e.g. “Morning yoga by the lotus pond”";
    markDirty();
  }

  /* ---------------- keywords ---------------- */
  function renderKeywords() {
    var box = $("kw-box");
    box.querySelectorAll(".chip").forEach(function (c) {
      c.remove();
    });
    keywords.forEach(function (k, i) {
      var chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = k;
      var x = document.createElement("button");
      x.type = "button";
      x.setAttribute("aria-label", "Remove " + k);
      x.textContent = "×";
      x.addEventListener("click", function () {
        keywords.splice(i, 1);
        renderKeywords();
        markDirty();
      });
      chip.appendChild(x);
      box.insertBefore(chip, $("kw-input"));
    });
  }
  function addKeyword(v) {
    v = v.trim().replace(/,$/, "").trim();
    if (!v || keywords.length >= 20) return;
    if (keywords.map(function (k) { return k.toLowerCase(); }).indexOf(v.toLowerCase()) === -1) keywords.push(v.slice(0, 50));
    renderKeywords();
    markDirty();
  }

  /* ---------------- counts / SEO preview ---------------- */
  function updateCounts() {
    if (!quill) return;
    var words = quill.getText().trim().split(/\s+/).filter(Boolean).length;
    $("word-count").textContent = words.toLocaleString("en-IN") + " word" + (words === 1 ? "" : "s");
    $("read-time").textContent = Math.max(1, Math.ceil(words / 200)) + " min read";
  }
  function updateSerp() {
    var title = $("metaTitle").value.trim() || $("title").value.trim() || "Your blog title";
    var desc = $("metaDescription").value.trim() || $("excerpt").value.trim() || quill.getText().trim().slice(0, 160) || "Your meta description will show here.";
    var slug = $("slug").value.trim() || slugify($("title").value) || "your-blog";
    $("serp-title").textContent = title.slice(0, 70);
    $("serp-desc").textContent = desc.length > 165 ? desc.slice(0, 162) + "…" : desc;
    $("serp-url").textContent = "vedvan.in › " + slug + ".html";
  }

  /* ---------------- save ---------------- */
  async function save(forceStatus) {
    if (saving) return;
    var alertEl = $("ed-alert");
    A.showAlert(alertEl, "");
    var title = $("title").value.trim();
    var problems = [];
    if (!title) problems.push("a title");
    if (!coverFile && !(blog && blog.imageSrc)) problems.push("a cover image");
    if (isContentEmpty()) problems.push("some content");
    if (problems.length) {
      A.showAlert(alertEl, "Please add " + problems.join(", ").replace(/, ([^,]*)$/, " and $1") + " before saving.");
      alertEl.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    var fd = new FormData();
    fd.append("title", title);
    fd.append("content", getContent());
    fd.append("excerpt", $("excerpt").value.trim());
    fd.append("category", $("category").value);
    fd.append("imageAlt", $("imageAlt").value.trim());
    fd.append("metaTitle", $("metaTitle").value.trim());
    fd.append("metaDescription", $("metaDescription").value.trim());
    fd.append("metaKeywords", JSON.stringify(keywords));
    var slug = slugify($("slug").value);
    if (slug) fd.append("blogSlug", slug);
    if (hasPerm("blogs.publish")) fd.append("status", forceStatus || $("status").value);
    else if (!blog) fd.append("status", "draft");
    if (coverFile) fd.append("cover", coverFile);

    saving = true;
    var buttons = [$("btn-save"), $("btn-publish")];
    buttons.forEach(function (b) {
      A.setLoading(b, true);
    });
    setState("saving", "Saving…");
    try {
      var wasPublished = !!blog && blog.status === "published";
      var res = blog ? await A.request("PATCH", "/blogs/" + blog._id, fd) : await A.request("POST", "/blogs", fd);
      var isNew = !blog;
      blog = res.blog;
      coverFile = null;
      if (blog.status === "published" && !wasPublished) {
        // Just published: clear everything so the next blog starts fresh
        var published = blog;
        resetEditor();
        showPublished(published);
        toast("Published");
        return;
      }
      if (isNew) history.replaceState(null, "", "?id=" + encodeURIComponent(blog._id));
      fill(blog);
      toast(res.message || "Saved");
    } catch (err) {
      setState("error", "Not saved");
      A.showAlert(alertEl, err.message);
      alertEl.scrollIntoView({ behavior: "smooth", block: "center" });
    } finally {
      saving = false;
      buttons.forEach(function (b) {
        A.setLoading(b, false);
      });
    }
  }

  /** Back to an empty "New blog": every field, keyword, cover and the editor content. */
  function resetEditor() {
    blog = null;
    blogId = null;
    coverFile = null;
    keywords = [];
    slugTouched = false;
    history.replaceState(null, "", location.pathname);
    ["title", "slug", "excerpt", "category", "imageAlt", "metaTitle", "metaDescription", "kw-input"].forEach(function (id) {
      $(id).value = "";
    });
    $("status").value = "draft";
    $("cover-input").value = "";
    $("doc-input").value = "";
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    coverPreviewUrl = null;
    $("cover-img").removeAttribute("src");
    showCover(null);
    renderKeywords();
    quill.setContents([], "silent");
    quill.history.clear();
    ["excerpt-count", "mt-count", "md-count"].forEach(function (id) {
      $(id).textContent = "0";
    });
    $("ed-heading").textContent = "New blog";
    document.title = "Blog editor | Vedvan";
    $("byline").textContent = "By " + me.fullName;
    $("btn-preview").hidden = true;
    $("danger-zone").hidden = true;
    A.showAlert($("ed-alert"), "");
    autosize($("title"));
    updateCounts();
    updateSerp();
    updateButtons();
    dirty = false;
    setState("idle", "Not saved yet");
  }

  function showPublished(b) {
    $("ed-success-title").textContent = "“" + b.title + "”";
    $("ed-success-link").href = A.blogUrl(b.blogSlug);
    $("ed-success").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
    $("title").focus({ preventScroll: true });
  }

  /* ---------------- Google Doc (.docx) import ---------------- */
  var MAMMOTH_URL = "https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js";
  var MAX_DOC_MB = 20;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement("script");
      el.src = src;
      el.onload = resolve;
      el.onerror = function () {
        reject(new Error("Couldn't load the document converter. Check your connection and try again."));
      };
      document.head.appendChild(el);
    });
  }

  function base64ToBlob(b64, type) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: type });
  }

  /** Uploads an image found in the document; returns its URL or "" when it can't be used. */
  async function uploadDocImage(image, stats) {
    var type = image.contentType;
    if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(type)) {
      stats.skipped++;
      return "";
    }
    try {
      var blob = base64ToBlob(await image.read("base64"), type);
      if (blob.size > MAX_MB * 1024 * 1024) {
        stats.skipped++;
        return "";
      }
      var fd = new FormData();
      fd.append("images", new File([blob], "doc-image-" + (stats.uploaded + 1) + "." + type.split("/")[1], { type: type }));
      fd.append("category", "blog");
      fd.append("alt", ($("title").value || "Blog image").slice(0, 200));
      var res = await A.request("POST", "/images", fd);
      stats.uploaded++;
      return res.images[0].url;
    } catch (err) {
      stats.skipped++;
      return "";
    }
  }

  /** Makes converted HTML fit the editor: no document title, headings from h2, no empty lines or bookmarks. */
  function tidyImported(html, stats) {
    var tpl = document.createElement("template");
    tpl.innerHTML = html;
    var root = tpl.content;

    // A single Heading 1 at the very top is the document's title, not content
    var h1s = root.querySelectorAll("h1");
    if (h1s.length === 1 && root.firstElementChild === h1s[0]) {
      h1s[0].remove();
      stats.titleSkipped = true;
    }
    // The article title is the page's h1, so the doc's top heading level becomes h2 (the editor offers h2 to h4)
    var levels = Array.prototype.map.call(root.querySelectorAll("h1,h2,h3,h4,h5,h6"), function (h) {
      return Number(h.tagName[1]);
    });
    var shift = levels.length ? 2 - Math.min.apply(null, levels) : 0;
    root.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach(function (h) {
      var level = Math.min(4, Math.max(2, Number(h.tagName[1]) + shift));
      var n = document.createElement("h" + level);
      n.innerHTML = h.innerHTML;
      h.replaceWith(n);
    });
    // Bookmarks and internal "#" links (e.g. a table of contents) don't work on the website
    root.querySelectorAll("a").forEach(function (a) {
      var href = a.getAttribute("href") || "";
      if (!href || href.charAt(0) === "#") a.replaceWith.apply(a, a.childNodes);
    });
    root.querySelectorAll("img").forEach(function (img) {
      if (!img.getAttribute("src")) img.remove();
    });
    stats.tables = root.querySelectorAll("table").length;
    root.querySelectorAll("p, h2, h3, h4, li").forEach(function (el) {
      if (!el.textContent.trim() && !el.querySelector("img")) el.remove();
    });
    var box = document.createElement("div");
    box.appendChild(root);
    return box.innerHTML;
  }

  async function importDoc(file) {
    if (!file) return;
    if (!/\.docx$/i.test(file.name)) {
      return toast("Please choose a .docx file. In Google Docs: File › Download › Microsoft Word (.docx)", true);
    }
    if (file.size > MAX_DOC_MB * 1024 * 1024) return toast("Document is too large (max " + MAX_DOC_MB + " MB)", true);
    if (!isContentEmpty()) {
      var ok = await confirmDialog("Replace the current content?", "The text in the editor will be replaced with the content of “" + file.name + "”. Title, cover image and SEO fields stay as they are.", "Replace");
      if (!ok) return;
    }

    var btn = $("doc-btn");
    btn.classList.add("is-loading");
    btn.querySelector("span").textContent = "Importing…";
    var prevState = $("save-state").textContent;
    setState("saving", "Importing document…");
    var stats = { uploaded: 0, skipped: 0, tables: 0, titleSkipped: false };
    try {
      if (!window.mammoth) await loadScript(MAMMOTH_URL);
      var M = window.mammoth;
      var result = await M.convertToHtml(
        { arrayBuffer: await file.arrayBuffer() },
        {
          styleMap: ["p[style-name='Title'] => !", "p[style-name='Subtitle'] => !"],
          convertImage: M.images.imgElement(async function (image) {
            return { src: await uploadDocImage(image, stats) };
          }),
        }
      );
      var html = tidyImported(result.value, stats);
      if (!html.replace(/<[^>]*>/g, "").trim() && !/<img/i.test(html)) throw new Error("This document looks empty.");

      quill.setContents([], "silent");
      quill.clipboard.dangerouslyPasteHTML(0, html, "user");
      quill.setSelection(0, 0, "silent");
      markDirty();
      updateCounts();
      updateSerp();

      var notes = [];
      if (stats.uploaded) notes.push(stats.uploaded + " image" + (stats.uploaded === 1 ? "" : "s") + " uploaded");
      if (stats.skipped) notes.push(stats.skipped + " image" + (stats.skipped === 1 ? "" : "s") + " skipped");
      if (stats.tables) notes.push("tables were turned into plain text");
      toast("Content imported" + (notes.length ? ": " + notes.join(", ") : "") + ". Review it, then save.");
      quill.root.parentElement.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      setState(dirty ? "dirty" : "idle", dirty ? "Unsaved changes" : prevState);
      toast(err.message && !/zip|central directory|end of data/i.test(err.message) ? err.message : "Couldn't read this file. Make sure it's a .docx downloaded from Google Docs or Word.", true);
    } finally {
      btn.classList.remove("is-loading");
      btn.querySelector("span").textContent = "Import Google Doc";
      $("doc-input").value = "";
    }
  }

  async function removeBlog() {
    if (!blog) return;
    if (!(await confirmDialog("Delete “" + blog.title + "”?", "The blog, its cover image and its view statistics will be permanently deleted.", "Delete"))) return;
    try {
      await A.request("DELETE", "/blogs/" + blog._id);
      dirty = false;
      location.replace("index.html#blogs");
    } catch (err) {
      toast(err.message, true);
    }
  }

  /* ---------------- settings drawer (tablet / mobile) ---------------- */
  function toggleSide(open) {
    $("ed-side").classList.toggle("is-open", open);
    $("ed-scrim").hidden = !open;
    $("btn-settings").setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("no-scroll", open);
  }

  /* ---------------- events ---------------- */
  function bind() {
    var title = $("title");
    title.addEventListener("input", function () {
      autosize(title);
      if (!slugTouched) $("slug").value = slugify(title.value);
      updateSerp();
      markDirty();
    });
    title.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        quill.focus();
      }
    });
    window.addEventListener("resize", function () {
      autosize(title);
    });

    $("slug").addEventListener("input", function () {
      slugTouched = $("slug").value.trim() !== "";
      updateSerp();
      markDirty();
    });
    $("slug").addEventListener("blur", function () {
      $("slug").value = slugify($("slug").value);
      updateSerp();
    });

    [
      ["excerpt", "excerpt-count"],
      ["metaTitle", "mt-count"],
      ["metaDescription", "md-count"],
    ].forEach(function (p) {
      $(p[0]).addEventListener("input", function () {
        $(p[1]).textContent = $(p[0]).value.length;
        updateSerp();
        markDirty();
      });
    });
    $("imageAlt").addEventListener("input", markDirty);
    $("category").addEventListener("change", markDirty);
    $("status").addEventListener("change", function () {
      updateButtons();
      markDirty();
    });

    var kw = $("kw-input");
    kw.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === ",") {
        e.preventDefault();
        addKeyword(kw.value);
        kw.value = "";
      } else if (e.key === "Backspace" && !kw.value && keywords.length) {
        keywords.pop();
        renderKeywords();
        markDirty();
      }
    });
    kw.addEventListener("blur", function () {
      if (kw.value.trim()) {
        addKeyword(kw.value);
        kw.value = "";
      }
    });
    $("kw-box").addEventListener("click", function (e) {
      if (e.target === $("kw-box")) kw.focus();
    });

    // cover: click, drag & drop
    $("cover-input").addEventListener("change", function (e) {
      setCover(e.target.files[0]);
      e.target.value = "";
    });
    var drop = $("cover-drop");
    ["dragenter", "dragover"].forEach(function (t) {
      drop.addEventListener(t, function (e) {
        e.preventDefault();
        drop.classList.add("is-drag");
      });
    });
    ["dragleave", "drop"].forEach(function (t) {
      drop.addEventListener(t, function (e) {
        e.preventDefault();
        drop.classList.remove("is-drag");
      });
    });
    drop.addEventListener("drop", function (e) {
      setCover(e.dataTransfer.files[0]);
    });

    // Google Doc import: pick or drop a .docx
    $("doc-input").addEventListener("change", function (e) {
      importDoc(e.target.files[0]);
    });
    var importBox = $("ed-import");
    ["dragenter", "dragover"].forEach(function (t) {
      importBox.addEventListener(t, function (e) {
        e.preventDefault();
        importBox.classList.add("is-drag");
      });
    });
    ["dragleave", "drop"].forEach(function (t) {
      importBox.addEventListener(t, function (e) {
        e.preventDefault();
        importBox.classList.remove("is-drag");
      });
    });
    importBox.addEventListener("drop", function (e) {
      importDoc(e.dataTransfer.files[0]);
    });
    $("ed-success-close").addEventListener("click", function () {
      $("ed-success").hidden = true;
    });
    // Starting the next blog hides the "published" notice
    $("title").addEventListener("input", function () {
      $("ed-success").hidden = true;
    });

    $("btn-save").addEventListener("click", function () {
      save();
    });
    $("btn-publish").addEventListener("click", function () {
      $("status").value = "published";
      updateButtons();
      save("published");
    });
    $("btn-delete").addEventListener("click", removeBlog);

    $("btn-settings").addEventListener("click", function () {
      toggleSide(!$("ed-side").classList.contains("is-open"));
    });
    $("side-close").addEventListener("click", function () {
      toggleSide(false);
    });
    $("ed-scrim").addEventListener("click", function () {
      toggleSide(false);
    });

    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
      if (e.key === "Escape" && $("ed-side").classList.contains("is-open")) toggleSide(false);
    });
    window.addEventListener("beforeunload", function (e) {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  }

  // Quill is loaded from a CDN with defer, before this file runs
  if (window.Quill) init();
  else window.addEventListener("load", init);
})();
