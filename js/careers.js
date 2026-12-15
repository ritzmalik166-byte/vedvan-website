/*
 * Careers page (careers.html): the job application form.
 * Validates like the API (backend/controllers/career.controller.js), checks the résumé is a PDF under 5 MB,
 * sends multipart POST /api/careers with upload progress, and shows the server's answer:
 * field errors under each field, a form-level message for everything else, a success panel when it worked.
 * Name / phone / email rules are shared with the enquiry forms (js/enquiry.js → VedvanEnquiry.rules).
 */
(function () {
  var form = document.querySelector(".js-careers-form");
  if (!form) return;

  var MAX_MB = 5;
  var COVER_MAX = 5000;
  var TIMEOUT_MS = 90000;

  var $ = function (sel, root) {
    return (root || form).querySelector(sel);
  };
  var statusEl = document.getElementById("careers-status");
  var button = document.getElementById("careers-submit");
  var label = $(".js-careers-submit-label");
  var labelText = label.textContent;
  var drop = $(".js-resume-drop");
  var fileInput = form.elements.resume;
  var removeBtn = $(".js-resume-remove");
  var cover = form.elements.coverLetter;
  var coverCount = $(".js-cover-count");
  var consent = form.elements.consent;
  var progress = $(".js-careers-progress");
  var progressBar = $(".careers-progress__bar");
  var progressFill = $(".js-progress-fill");
  var progressText = $(".js-progress-text");
  var success = document.querySelector(".js-careers-success");
  var successText = document.querySelector(".js-careers-success-text");

  var resumeFile = null; // the chosen PDF (kept here so drag-and-drop works in every browser)
  var sending = false;

  function apiBase() {
    return window.VEDVAN_ENV && window.VEDVAN_ENV.API_BASE;
  }

  /* ---------------- rules ---------------- */
  var shared = (window.VedvanEnquiry && window.VedvanEnquiry.rules) || {};
  var RULES = {
    name: shared.name,
    phone: shared.phone,
    email: shared.email,
    position: function (v) {
      return v ? "" : "Please choose the role you're applying for";
    },
    experience: function (v) {
      return v ? "" : "Please choose your experience";
    },
    coverLetter: function (v) {
      return v.trim().length > COVER_MAX ? "Cover letter can be at most " + COVER_MAX + " characters" : "";
    },
  };
  var KEYS = ["name", "phone", "email", "position", "experience", "resume", "coverLetter"];

  function fileError(file) {
    if (!file) return "Please upload your résumé (PDF)";
    var isPdfName = /\.pdf$/i.test(file.name);
    var isPdfType = !file.type || file.type === "application/pdf";
    if (!isPdfName || !isPdfType) return "Your résumé must be a PDF file";
    if (file.size === 0) return "This file is empty. Please choose another PDF";
    if (file.size > MAX_MB * 1024 * 1024) return "Your résumé is too large (" + fmtSize(file.size) + "). Please upload a PDF under " + MAX_MB + " MB.";
    return "";
  }

  function fmtSize(bytes) {
    return bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1024 / 1024).toFixed(1) + " MB";
  }

  /* ---------------- field errors ---------------- */
  function fieldEl(key) {
    return key === "resume" ? fileInput : form.elements[key];
  }
  function wrapOf(el) {
    return el.closest(".contact-field");
  }
  function errorEl(key) {
    var el = fieldEl(key);
    var wrap = wrapOf(el);
    var p = wrap.querySelector(".enq-error");
    if (!p) {
      p = document.createElement("p");
      p.className = "enq-error";
      p.id = el.id + "-error";
      p.hidden = true;
      // Before the cover-letter counter, so the message sits right under the box
      var counter = wrap.querySelector(".careers-counter");
      wrap.insertBefore(p, counter || null);
    }
    return p;
  }
  function setError(key, msg) {
    var el = fieldEl(key);
    if (!el) return;
    var p = errorEl(key);
    p.textContent = msg || "";
    p.hidden = !msg;
    if (msg) {
      el.setAttribute("aria-invalid", "true");
      el.setAttribute("aria-describedby", p.id);
    } else {
      el.removeAttribute("aria-invalid");
      el.removeAttribute("aria-describedby");
    }
    if (key === "resume") drop.classList.toggle("is-invalid", !!msg);
  }
  function check(key) {
    var msg = key === "resume" ? fileError(resumeFile) : RULES[key] ? RULES[key](fieldEl(key).value) : "";
    setError(key, msg);
    return msg;
  }

  function status(msg, kind) {
    statusEl.textContent = msg || "";
    statusEl.hidden = !msg;
    statusEl.className = "contact-status" + (kind ? " is-" + kind : "");
  }

  ["name", "phone", "email", "position", "experience", "coverLetter"].forEach(function (key) {
    var el = fieldEl(key);
    var isSelect = el.tagName === "SELECT";
    el.addEventListener("blur", function () {
      if (el.value.trim() || el.hasAttribute("aria-invalid")) check(key);
    });
    el.addEventListener(isSelect ? "change" : "input", function () {
      if (el.hasAttribute("aria-invalid") || isSelect) check(key);
      if (!statusEl.hidden && statusEl.classList.contains("is-error") && !form.querySelector('[aria-invalid="true"]')) status("");
    });
  });

  /* ---------------- consent ---------------- */
  var consentWrap = consent.closest(".contact-consent");
  function setConsentError(on) {
    consentWrap.classList.toggle("is-invalid", on);
    if (on) consent.setAttribute("aria-invalid", "true");
    else consent.removeAttribute("aria-invalid");
  }
  consent.addEventListener("change", function () {
    if (consent.checked) setConsentError(false);
  });

  /* ---------------- résumé picker + drag and drop ---------------- */
  function showFile(file) {
    resumeFile = file || null;
    drop.classList.toggle("has-file", !!file);
    $(".careers-drop__empty").hidden = !!file;
    $(".careers-drop__file").hidden = !file;
    removeBtn.hidden = !file;
    $(".js-resume-name").textContent = file ? file.name : "";
    $(".js-resume-size").textContent = file ? fmtSize(file.size) + " · PDF" : "";
  }

  function pickFile(file) {
    showFile(file);
    var msg = check("resume");
    if (msg) {
      // Keep an invalid choice out of the form, but leave its name visible next to the message
      fileInput.value = "";
      resumeFile = null;
    }
  }

  fileInput.addEventListener("change", function () {
    pickFile(fileInput.files && fileInput.files[0]);
  });
  removeBtn.addEventListener("click", function (e) {
    e.preventDefault(); // inside the <label>: don't open the file picker
    e.stopPropagation();
    fileInput.value = "";
    showFile(null);
    setError("resume", "");
    fileInput.focus();
  });

  ["dragenter", "dragover"].forEach(function (type) {
    drop.addEventListener(type, function (e) {
      e.preventDefault();
      if (!sending) drop.classList.add("is-dragover");
    });
  });
  ["dragleave", "dragend", "drop"].forEach(function (type) {
    drop.addEventListener(type, function () {
      drop.classList.remove("is-dragover");
    });
  });
  drop.addEventListener("drop", function (e) {
    e.preventDefault();
    if (sending) return;
    var files = e.dataTransfer && e.dataTransfer.files;
    if (!files || !files.length) return;
    if (files.length > 1) {
      setError("resume", "Please upload only one file");
      return;
    }
    try {
      // Put the dropped file into the input too (keeps the form state honest)
      var dt = new DataTransfer();
      dt.items.add(files[0]);
      fileInput.files = dt.files;
    } catch (err) {
      /* older browsers: resumeFile is used instead */
    }
    pickFile(files[0]);
  });

  /* ---------------- cover letter counter ---------------- */
  function syncCount() {
    var n = cover.value.length;
    coverCount.textContent = n;
    coverCount.parentNode.classList.toggle("is-near", n > COVER_MAX * 0.9);
  }
  cover.addEventListener("input", syncCount);
  syncCount();

  /* ---------------- "Apply now" on a role card ---------------- */
  document.querySelectorAll("[data-position]").forEach(function (a) {
    a.addEventListener("click", function () {
      var select = form.elements.position;
      select.value = a.getAttribute("data-position");
      check("position");
      // Focus after the smooth scroll has started, without jumping the page
      setTimeout(function () {
        form.elements.name.focus({ preventScroll: true });
      }, 600);
    });
  });

  // Spam trap: real visitors never see or fill it
  var hp = document.createElement("div");
  hp.className = "enq-hp";
  hp.setAttribute("aria-hidden", "true");
  hp.innerHTML = '<label>Leave this empty <input name="website" tabindex="-1" autocomplete="off" /></label>';
  form.appendChild(hp);

  /* ---------------- loader ---------------- */
  function setLoading(on) {
    sending = on;
    form.classList.toggle("is-sending", on);
    form.setAttribute("aria-busy", String(on));
    button.disabled = on;
    button.classList.toggle("is-loading", on);
    label.textContent = on ? "Submitting…" : labelText;
    progress.hidden = !on;
    if (on) setProgress(0);
    else progress.classList.remove("is-processing");
  }

  function setProgress(pct) {
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    progressFill.style.width = pct + "%";
    progressBar.setAttribute("aria-valuenow", String(pct));
    if (pct < 100) {
      progress.classList.remove("is-processing");
      progressText.textContent = "Uploading your application… " + pct + "%";
    } else {
      progress.classList.add("is-processing");
      progressText.textContent = "Upload complete. Saving your application…";
    }
  }

  /* ---------------- API ---------------- */
  // XMLHttpRequest rather than fetch, for upload progress. Resolves with { status, data }.
  function send(body) {
    return new Promise(function (resolve, reject) {
      var base = apiBase();
      if (!base) return reject(friendly("CONFIG", "The form isn't connected right now. Please email your résumé to connect@thevedvan.com."));

      var xhr = new XMLHttpRequest();
      xhr.open("POST", base + "/careers");
      xhr.timeout = TIMEOUT_MS;
      xhr.setRequestHeader("Accept", "application/json");
      xhr.upload.addEventListener("progress", function (e) {
        if (e.lengthComputable) setProgress((e.loaded / e.total) * 100);
      });
      xhr.upload.addEventListener("load", function () {
        setProgress(100);
      });
      xhr.addEventListener("load", function () {
        var data = {};
        try {
          data = JSON.parse(xhr.responseText || "{}");
        } catch (e) {
          data = {};
        }
        resolve({ status: xhr.status, data: data });
      });
      xhr.addEventListener("error", function () {
        reject(friendly("NETWORK", "Can't reach the server. Please check your internet connection and try again."));
      });
      xhr.addEventListener("timeout", function () {
        reject(friendly("TIMEOUT", "This is taking longer than expected. Please check your connection and try again."));
      });
      xhr.addEventListener("abort", function () {
        reject(friendly("ABORT", "The upload was cancelled. Please try again."));
      });
      xhr.send(body);
    });
  }

  function friendly(code, message) {
    var err = new Error(message);
    err.code = code;
    return err;
  }

  /** A clear message for every kind of failed response. */
  function errorFor(res) {
    var d = res.data || {};
    var err = new Error();
    err.fields = (d.details && d.details.fields) || null;
    if (res.status === 0) err.message = "Can't reach the server. Please try again.";
    else if (res.status === 413) {
      err.message = d.message || "Your résumé is too large. Please upload a PDF under " + MAX_MB + " MB.";
      err.fields = err.fields || { resume: err.message };
    } else if (res.status === 429) err.message = d.message || "Too many applications from your network. Please try again in an hour.";
    else if (res.status >= 500) err.message = "Something went wrong on our side. Please try again in a few minutes, or email your résumé to connect@thevedvan.com.";
    else err.message = d.message || "We couldn't submit your application. Please check the form and try again.";
    return err;
  }

  /* ---------------- submit ---------------- */
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (sending) return;
    status("");

    var bad = KEYS.filter(function (k) {
      return check(k);
    });
    var consentMissing = !consent.checked;
    setConsentError(consentMissing);
    if (bad.length || consentMissing) {
      if (bad.length) fieldEl(bad[0]).focus();
      else consent.focus();
      status(
        bad.length > 1 || (bad.length && consentMissing)
          ? "Please correct the highlighted fields."
          : consentMissing && !bad.length
            ? "Please agree to let us store your details so we can review your application."
            : "",
        "error"
      );
      return;
    }

    var body = new FormData();
    body.append("name", form.elements.name.value.trim().replace(/\s+/g, " "));
    body.append("phone", form.elements.phone.value.trim());
    body.append("email", form.elements.email.value.trim());
    body.append("position", form.elements.position.value);
    body.append("experience", form.elements.experience.value);
    if (cover.value.trim()) body.append("coverLetter", cover.value.trim());
    body.append("source", "careers");
    body.append("website", form.elements.website.value);
    body.append("resume", resumeFile, resumeFile.name);

    setLoading(true);
    try {
      var res = await send(body);
      if (res.status < 200 || res.status >= 300 || res.data.success === false) throw errorFor(res);
      done(res.data.message || "Thank you for applying! Our team will review your application.");
    } catch (err) {
      setLoading(false);
      var focused = false;
      if (err.fields) {
        Object.keys(err.fields).forEach(function (k) {
          if (KEYS.indexOf(k) === -1) return;
          setError(k, err.fields[k]);
          if (!focused) {
            fieldEl(k).focus();
            focused = true;
          }
        });
      }
      status(err.message, "error");
      if (!focused) statusEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  });

  function done(message) {
    setLoading(false);
    form.reset();
    showFile(null);
    KEYS.forEach(function (k) {
      setError(k, "");
    });
    syncCount();
    status("");
    form.hidden = true;
    successText.textContent = message;
    success.hidden = false;
    success.focus({ preventScroll: true });
    success.scrollIntoView({ block: "center", behavior: "smooth" });
    if (window.ScrollTrigger) window.ScrollTrigger.refresh();
  }

  document.querySelector(".js-careers-again").addEventListener("click", function () {
    success.hidden = true;
    form.hidden = false;
    form.elements.name.focus();
    if (window.ScrollTrigger) window.ScrollTrigger.refresh();
  });
})();
