/*
 * Enquiry forms (home page "Request a Private Visit", blog sidebar).
 * Validates like the API (backend/lib/enquiryValidation.js), shows errors under each field,
 * sends POST /api/enquiries and downloads the brochure for brochure requests.
 *
 *   VedvanEnquiry.attach(form, {
 *     names:  { type, name, phone, email, date },   // input names in this form
 *     wrap:   function (input) { return input's field container },
 *     status: element for the form-level message,
 *     button: submit button, label: element whose text shows "Sending…",
 *     source: "home" | "blog:<slug>",
 *     onSuccess: function (message, type) {}
 *   });
 */
(function () {
  var script = document.currentScript;
  var BROCHURE_URL = new URL("../assets/brochure/blank.pdf", script.src).href;
  var BROCHURE_NAME = "Vedvan-Brochure.pdf";
  var MAX_DAYS_AHEAD = 365;

  function apiBase() {
    return window.VEDVAN_ENV.API_BASE; // from .env via js/env.js
  }

  /* ---------------- rules (same as the API) ---------------- */
  var NAME_RE = /^\p{L}+(?: \p{L}+)*$/u;
  var EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

  function ymd(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function dateBounds() {
    var today = new Date();
    var max = new Date();
    max.setDate(max.getDate() + MAX_DAYS_AHEAD);
    return { min: ymd(today), max: ymd(max) };
  }

  var RULES = {
    name: function (v) {
      v = v.trim().replace(/\s+/g, " ");
      if (!v) return "Please enter your name";
      if (!NAME_RE.test(v)) return "Name can only contain letters and spaces";
      if (v.replace(/ /g, "").length < 3) return "Name must be at least 3 letters";
      if (v.length > 60) return "Name can be at most 60 characters";
      return "";
    },
    phone: function (v) {
      v = v.trim();
      if (!v) return "Please enter your mobile number";
      if (/[^\d\s+()-]/.test(v)) return "Mobile number can only contain digits";
      var d = v.replace(/\D/g, "");
      if (d.length === 12 && d.indexOf("91") === 0) d = d.slice(2);
      else if (d.length === 11 && d.charAt(0) === "0") d = d.slice(1);
      if (!/^[6-9]\d{9}$/.test(d)) return "Please enter a valid 10-digit mobile number";
      return "";
    },
    email: function (v) {
      v = v.trim();
      if (!v) return "Please enter your email";
      if (v.length > 254 || !EMAIL_RE.test(v) || v.indexOf("..") !== -1) return "Please enter a valid email address";
      return "";
    },
    date: function (v) {
      v = v.trim();
      if (!v) return "Please choose a preferred date";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Please choose a valid date";
      var p = v.split("-").map(Number);
      var d = new Date(p[0], p[1] - 1, p[2]);
      if (d.getFullYear() !== p[0] || d.getMonth() !== p[1] - 1 || d.getDate() !== p[2]) return "Please choose a valid date";
      var b = dateBounds();
      if (v < b.min) return "Please choose a date from today onwards";
      if (v > b.max) return "Please choose a date within the next 12 months";
      return "";
    },
  };

  /* ---------------- API + brochure ---------------- */
  async function send(payload) {
    var res;
    try {
      res = await fetch(apiBase() + "/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (e) {
      throw new Error("Can't reach the server. Please check your connection and try again.");
    }
    var data = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) {
      var err = new Error(data.message || "Something went wrong. Please try again.");
      err.fields = (data.details && data.details.fields) || null;
      throw err;
    }
    return data;
  }

  function downloadBrochure() {
    var a = document.createElement("a");
    a.href = BROCHURE_URL;
    a.download = BROCHURE_NAME;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* ---------------- form wiring ---------------- */
  function attach(form, o) {
    var names = Object.assign({ type: "enquiryType", name: "name", phone: "phone", email: "email", date: "preferredDate" }, o.names);
    var KEYS = ["name", "phone", "email", "date"];
    var SERVER_KEY = { name: "name", phone: "phone", email: "email", preferredDate: "date" };
    var input = function (key) {
      return form.elements[names[key]];
    };
    form.noValidate = true;

    var dateInput = input("date");
    if (dateInput) {
      var b = dateBounds();
      dateInput.min = b.min;
      dateInput.max = b.max;
    }

    // Spam trap: real visitors never see or fill it
    if (!form.elements.website) {
      var hp = document.createElement("div");
      hp.className = "enq-hp";
      hp.setAttribute("aria-hidden", "true");
      hp.innerHTML = '<label>Leave this empty <input name="website" tabindex="-1" autocomplete="off" /></label>';
      form.appendChild(hp);
    }

    function type() {
      // A hidden input fixes the type (the forms no longer offer a choice)
      var r = form.elements[names.type];
      return (r && r.value) || "private-presentation";
    }
    function needsDate() {
      return type() !== "brochure";
    }

    function errorEl(el) {
      var wrap = o.wrap(el) || el.parentNode;
      var p = wrap.querySelector(".enq-error");
      if (!p) {
        p = document.createElement("p");
        p.className = "enq-error";
        p.id = (el.id || names.name + Math.random().toString(36).slice(2, 7)) + "-error";
        p.hidden = true;
        wrap.appendChild(p);
      }
      return p;
    }
    function setError(el, msg) {
      if (!el) return;
      var p = errorEl(el);
      p.textContent = msg || "";
      p.hidden = !msg;
      if (msg) {
        el.setAttribute("aria-invalid", "true");
        el.setAttribute("aria-describedby", p.id);
      } else {
        el.removeAttribute("aria-invalid");
        el.removeAttribute("aria-describedby");
      }
    }
    function check(key) {
      var el = input(key);
      if (!el) return "";
      var msg = key === "date" && !needsDate() ? "" : RULES[key](el.value);
      setError(el, msg);
      return msg;
    }
    function status(msg, kind) {
      if (!o.status) return;
      o.status.textContent = msg || "";
      o.status.hidden = !msg;
      o.status.classList.toggle("is-error", kind === "error");
      o.status.classList.toggle("is-success", kind === "success");
    }

    KEYS.forEach(function (key) {
      var el = input(key);
      if (!el) return;
      // Check when leaving a field, then live while it's being fixed
      el.addEventListener("blur", function () {
        if (el.value.trim() || el.hasAttribute("aria-invalid")) check(key);
      });
      el.addEventListener(key === "date" ? "change" : "input", function () {
        if (el.hasAttribute("aria-invalid")) check(key);
        if (o.status && !o.status.hidden && o.status.classList.contains("is-success")) status("");
      });
    });
    form.addEventListener("change", function (e) {
      if (e.target.name === names.type) setError(dateInput, "");
    });

    var sending = false;
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (sending) return;
      status("");
      var bad = KEYS.filter(function (k) {
        return check(k);
      });
      if (bad.length) {
        input(bad[0]).focus();
        status(bad.length > 1 ? "Please correct the highlighted fields." : "", "error");
        return;
      }

      var t = type();
      var payload = {
        enquiryType: t,
        name: input("name").value.trim().replace(/\s+/g, " "),
        phone: input("phone").value.trim(),
        email: input("email").value.trim(),
        source: o.source || "website",
        website: form.elements.website ? form.elements.website.value : "",
      };
      if (needsDate() && dateInput) payload.preferredDate = dateInput.value;

      sending = true;
      var label = o.label || o.button;
      var labelText = label ? label.textContent : "";
      if (o.button) {
        o.button.disabled = true;
        o.button.setAttribute("aria-busy", "true");
      }
      if (label) label.textContent = labelText === labelText.toUpperCase() ? "SENDING…" : "Sending…";

      var message = null;
      try {
        var data = await send(payload);
        message = data.message || "Thank you! Our team will be in touch soon.";
        if (t === "brochure") downloadBrochure();
      } catch (err) {
        if (err.fields) {
          Object.keys(err.fields).forEach(function (k) {
            if (SERVER_KEY[k]) setError(input(SERVER_KEY[k]), err.fields[k]);
          });
        }
        status(err.message, "error");
      }

      sending = false;
      if (o.button) {
        o.button.disabled = false;
        o.button.removeAttribute("aria-busy");
      }
      if (label) label.textContent = labelText;
      if (message === null) return;

      // Clear the form; the type goes back to its default, so let the page update its layout and label
      form.reset();
      KEYS.forEach(function (k) {
        setError(input(k), "");
      });
      var checked = form.querySelector('input[name="' + names.type + '"]:checked');
      if (checked) checked.dispatchEvent(new Event("change", { bubbles: true }));
      if (o.onSuccess) o.onSuccess(message, t);
      else status(message, "success");
    });
  }

  window.VedvanEnquiry = { attach: attach, rules: RULES, downloadBrochure: downloadBrochure, brochureUrl: BROCHURE_URL };
})();
