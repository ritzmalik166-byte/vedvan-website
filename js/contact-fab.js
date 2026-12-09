/*
 * Floating contact menu (bottom-right on every page).
 * One round button opens three icon buttons above it, one after another:
 *   1. Call      -> tel: link (opens the phone's dialler, or the computer's calling app)
 *   2. WhatsApp  -> wa.me chat
 *   3. Enquiry   -> popup form (validation + sending: js/enquiry.js)
 *
 * Needs js/env.js and js/enquiry.js loaded before it (both deferred, in that order).
 */
(function () {
  /* ---------------- settings: put the real numbers here ---------------- */
  var CALL_NUMBER = "+910000000000"; // TODO: real sales number, with country code
  var WHATSAPP_NUMBER = "910000000000"; // TODO: WhatsApp number, digits only with country code
  var WHATSAPP_TEXT = "Hi, I'd like to know more about Vedvan.";

  // Popup image, resolved from this script's own location so it works on any page
  var SCRIPT_SRC = (document.currentScript && document.currentScript.src) || location.href;
  var POPUP_IMAGE = new URL("../assets/updates/Vedvan-Space-Dekstop-818-797px.jpg", SCRIPT_SRC).href;

  var SUBMIT_LABEL ={ "site-visit": "Request site visit", "private-presentation": "Request presentation", brochure: "Get the brochure" };

  function svg(paths, size) {
    size = size || 22;
    return (
      '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" aria-hidden="true" focusable="false" fill="none" ' +
      'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths + "</svg>"
    );
  }

  var ICON = {
    call: svg('<path d="M5 4h3.5L10 8.5 8 10a11 11 0 0 0 6 6l1.5-2 4.5 1.5V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/>'),
    whatsapp:
      '<svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16.003 3C8.832 3 3 8.83 3 15.997c0 2.293.6 4.533 1.74 6.507L3 29l6.65-1.71a12.96 12.96 0 0 0 6.35 1.66h.003C23.17 28.95 29 23.12 29 15.953 29 8.79 23.173 3 16.003 3Zm0 23.76h-.003a10.77 10.77 0 0 1-5.49-1.503l-.393-.233-3.947 1.014 1.054-3.847-.257-.394a10.73 10.73 0 0 1-1.65-5.8c0-5.95 4.843-10.79 10.79-10.79 5.947 0 10.787 4.84 10.787 10.747 0 5.957-4.84 10.806-10.89 10.806Zm5.917-8.083c-.323-.163-1.917-.946-2.214-1.054-.297-.107-.513-.163-.73.163-.216.324-.837 1.054-1.027 1.27-.19.217-.377.244-.7.08-.324-.162-1.367-.503-2.603-1.606-.963-.857-1.613-1.917-1.8-2.24-.19-.324-.02-.5.142-.66.146-.146.324-.38.487-.57.163-.19.216-.324.324-.54.107-.217.053-.407-.027-.57-.08-.163-.73-1.76-1-2.41-.264-.633-.53-.547-.73-.557l-.62-.01c-.217 0-.57.08-.867.407-.297.323-1.137 1.11-1.137 2.71 0 1.597 1.163 3.14 1.327 3.357.163.217 2.29 3.497 5.547 4.903.776.334 1.38.534 1.85.684.777.247 1.484.21 2.044.127.623-.093 1.917-.783 2.187-1.54.27-.757.27-1.407.19-1.54-.08-.137-.297-.217-.62-.38Z"/></svg>',
    enquiry: svg('<path d="M4 5h16v11H9l-5 4V5Z"/><path d="M8 9h8M8 12h5"/>'),
    chat: svg('<path d="M4 5h16v11H9l-5 4V5Z"/><circle cx="9" cy="10.5" r=".6" fill="currentColor"/><circle cx="12" cy="10.5" r=".6" fill="currentColor"/><circle cx="15" cy="10.5" r=".6" fill="currentColor"/>', 26),
    close: svg('<path d="M6 6l12 12M18 6 6 18"/>', 24),
    user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', 18),
    phone: svg('<path d="M5 4h3.5L10 8.5 8 10a11 11 0 0 0 6 6l1.5-2 4.5 1.5V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/>', 18),
    mail: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>', 18),
    date: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', 18),
    done: svg('<circle cx="12" cy="12" r="10.5"/><path d="m7 12.5 3.2 3.2L17 9"/>', 44),
  };

  function typeChip(value, label, checked) {
    return (
      '<label class="cfab-type"><input type="radio" name="enquiryType" value="' + value + '"' + (checked ? " checked" : "") + " />" +
      '<span class="cfab-type__btn">' + label + "</span></label>"
    );
  }

  function field(id, label, icon, attrs) {
    return (
      '<div class="cfab-field" id="' + id + '-field"><label class="cfab-sr" for="' + id + '">' + label + "</label>" +
      '<div class="cfab-field__box"><span class="cfab-field__icon" title="' + label + '">' + icon + "</span>" +
      '<input id="' + id + '" ' + attrs + " /></div></div>"
    );
  }

  var HTML =
    '<div class="cfab" id="cfab">' +
    '<ul class="cfab__menu" id="cfab-menu">' +
    '<li style="--i:0"><a class="cfab__item cfab__item--call" href="tel:' + CALL_NUMBER + '" aria-label="Call us" data-tip="Call us" tabindex="-1">' + ICON.call + "</a></li>" +
    '<li style="--i:1"><a class="cfab__item cfab__item--wa" href="https://wa.me/' + WHATSAPP_NUMBER + "?text=" + encodeURIComponent(WHATSAPP_TEXT) +
    '" target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp" data-tip="WhatsApp" tabindex="-1">' + ICON.whatsapp + "</a></li>" +
    '<li style="--i:2"><button type="button" class="cfab__item cfab__item--enq" id="cfab-enq" aria-haspopup="dialog" aria-label="Send an enquiry" data-tip="Enquire" tabindex="-1">' +
    ICON.enquiry + "</button></li>" +
    "</ul>" +
    '<button type="button" class="cfab__toggle" id="cfab-toggle" aria-expanded="false" aria-controls="cfab-menu" aria-label="Contact us">' +
    '<span class="cfab__toggle-open">' + ICON.chat + '</span><span class="cfab__toggle-close">' + ICON.close + "</span></button>" +
    "</div>" +
    '<div class="cfab-modal" id="cfab-modal" hidden data-lenis-prevent>' +
    '<div class="cfab-modal__backdrop" data-close></div>' +
    '<div class="cfab-modal__panel" role="dialog" aria-modal="true" aria-labelledby="cfab-title" aria-describedby="cfab-lead">' +
    '<button type="button" class="cfab-modal__close" data-close aria-label="Close">' + ICON.close + "</button>" +
    '<div class="cfab-modal__media">' +
    '<img src="' + POPUP_IMAGE + '" alt="A couple relaxing on the lawn in front of the Vedvan villas at dusk" loading="lazy" decoding="async" />' +
    '<span class="cfab-modal__tag">*Artistic Image</span>' +
    '<p class="cfab-modal__caption">Evenings that feel<br />like coming home.</p>' +
    "</div>" +
    '<div class="cfab-modal__body">' +
    '<p class="cfab-modal__eyebrow">Plan your visit</p>' +
    '<h2 class="cfab-modal__title" id="cfab-title">Enquire now</h2>' +
    '<p class="cfab-modal__lead" id="cfab-lead">Tell us what you\'d like and our team will get in touch.</p>' +
    '<form class="cfab-form" id="cfab-form" novalidate>' +
    '<fieldset class="cfab-types"><legend class="cfab-sr">Request type</legend>' +
    typeChip("private-presentation", "Private presentation") +
    typeChip("site-visit", "Site visit", true) +
    typeChip("brochure", "Brochure") +
    "</fieldset>" +
    field("cfab-name", "Full name", ICON.user, 'name="name" autocomplete="name" maxlength="60" required placeholder="Your full name"') +
    field("cfab-phone", "Phone", ICON.phone, 'name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="16" required placeholder="98765 43210"') +
    field("cfab-email", "Email", ICON.mail, 'name="email" type="email" autocomplete="email" maxlength="254" required placeholder="you@example.com"') +
    field("cfab-date", "Preferred date", ICON.date, 'name="preferredDate" type="date" required') +
    '<div class="cfab-hp" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off" /></label></div>' +
    '<p class="cfab-msg" id="cfab-msg" role="alert" hidden></p>' +
    '<button type="submit" class="cfab-submit cfab-bubble" id="cfab-submit">Request site visit</button>' +
    '<p class="cfab-note">We\'ll only use your details to contact you about Vedvan.</p>' +
    "</form>" +
    '<div class="cfab-done" id="cfab-done" hidden>' + ICON.done +
    '<h3>Thank you!</h3><p id="cfab-done-text">Our team will be in touch soon.</p>' +
    '<button type="button" class="cfab-submit cfab-bubble" data-close>Close</button></div>' +
    "</div></div></div>";

  function init() {
    // Replace the old WhatsApp-only button if a page still has it
    var old = document.querySelectorAll(".whatsapp-float");
    for (var i = 0; i < old.length; i++) old[i].remove();

    var holder = document.createElement("div");
    holder.innerHTML = HTML;
    while (holder.firstChild) document.body.appendChild(holder.firstChild);

    var $ = function (id) {
      return document.getElementById(id);
    };
    var root = $("cfab");
    var toggle = $("cfab-toggle");
    var items = root.querySelectorAll(".cfab__item");
    var modal = $("cfab-modal");
    var form = $("cfab-form");
    var done = $("cfab-done");
    var lastFocus = null;

    /* ---------- menu ---------- */
    function setMenu(open) {
      root.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close contact options" : "Contact us");
      for (var k = 0; k < items.length; k++) items[k].tabIndex = open ? 0 : -1;
    }
    toggle.addEventListener("click", function () {
      setMenu(!root.classList.contains("is-open"));
    });
    document.addEventListener("click", function (e) {
      if (root.classList.contains("is-open") && !root.contains(e.target)) setMenu(false);
    });
    root.querySelector(".cfab__item--call").addEventListener("click", function () {
      setMenu(false);
    });
    root.querySelector(".cfab__item--wa").addEventListener("click", function () {
      setMenu(false);
    });

    /* ---------- popup ---------- */
    function focusables() {
      return modal.querySelectorAll('button:not([disabled]), input:not([tabindex="-1"]):not([type="radio"]), input[type="radio"]:checked');
    }
    function openModal() {
      lastFocus = document.activeElement;
      setMenu(false);
      form.hidden = false;
      done.hidden = true;
      modal.hidden = false;
      document.documentElement.classList.add("cfab-lock");
      requestAnimationFrame(function () {
        modal.classList.add("is-open");
        form.elements.name.focus({ preventScroll: true });
      });
    }
    function closeModal() {
      if (modal.hidden) return;
      modal.classList.remove("is-open");
      document.documentElement.classList.remove("cfab-lock");
      setTimeout(function () {
        modal.hidden = true;
      }, 250);
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
      else toggle.focus({ preventScroll: true });
    }
    $("cfab-enq").addEventListener("click", function () {
      lastFocus = toggle;
      openModal();
    });
    modal.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]")) closeModal();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (!modal.hidden) closeModal();
        else if (root.classList.contains("is-open")) {
          setMenu(false);
          toggle.focus();
        }
      } else if (e.key === "Tab" && !modal.hidden) {
        // Keep focus inside the popup
        var f = Array.prototype.filter.call(focusables(), function (el) {
          return el.offsetParent !== null;
        });
        if (!f.length) return;
        var first = f[0];
        var last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    /* ---------- button hover: same "bubble" as the header PRIVATE VISIT button ---------- */
    // The gold drains away from (and refills towards) the point where the pointer enters / leaves
    Array.prototype.forEach.call(modal.querySelectorAll(".cfab-bubble"), function (btn) {
      function setOrigin(e) {
        var r = btn.getBoundingClientRect();
        var x = e.clientX - r.left;
        var y = e.clientY - r.top;
        btn.style.setProperty("--cfab-bx", x + "px");
        btn.style.setProperty("--cfab-by", y + "px");
        btn.style.setProperty("--cfab-bmax", Math.ceil(Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y))) + 2 + "px");
      }
      btn.addEventListener("pointerenter", setOrigin);
      btn.addEventListener("pointerleave", setOrigin);
    });

    /* ---------- form ---------- */
    function syncType() {
      var t = form.querySelector("input[name=enquiryType]:checked").value;
      $("cfab-submit").textContent = SUBMIT_LABEL[t];
      $("cfab-date-field").hidden = t === "brochure";
    }
    form.addEventListener("change", function (e) {
      if (e.target.name === "enquiryType") syncType();
    });
    syncType();

    if (window.VedvanEnquiry) {
      window.VedvanEnquiry.attach(form, {
        wrap: function (input) {
          return input.closest(".cfab-field");
        },
        status: $("cfab-msg"),
        button: $("cfab-submit"),
        source: "contact-fab:" + (location.pathname.replace(/^\/|\.html$/g, "") || "index"),
        onSuccess: function (message) {
          $("cfab-done-text").textContent = message;
          form.hidden = true;
          done.hidden = false;
          done.querySelector("button").focus();
        },
      });
    } else {
      // enquiry.js missing on this page: hide the enquiry button rather than show a form that can't send
      $("cfab-enq").parentNode.remove();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
