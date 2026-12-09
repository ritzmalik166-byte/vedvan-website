/*
 * Contact page (contact.html): the enquiry form and the FAQ accordion.
 * The form posts through js/enquiry.js (same API and validation as the homepage form).
 */
(function () {
  /* ---------- Enquiry form ---------- */
  var form = document.querySelector(".js-contact-form");
  if (form && window.VedvanEnquiry) {
    var status = document.getElementById("contact-status");
    var consent = form.elements.consent;
    var consentWrap = consent.closest(".contact-consent");
    var dateField = form.querySelector(".js-date-field");

    function setConsentError(on) {
      consentWrap.classList.toggle("is-invalid", on);
      if (on) consent.setAttribute("aria-invalid", "true");
      else consent.removeAttribute("aria-invalid");
    }

    // Registered before VedvanEnquiry.attach, so it runs first and can stop the send
    form.addEventListener("submit", function (e) {
      if (consent.checked) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setConsentError(true);
      status.textContent = "Please agree to be contacted so our team can reply.";
      status.className = "contact-status is-error";
      status.hidden = false;
      consent.focus();
    });
    consent.addEventListener("change", function () {
      if (!consent.checked) return;
      setConsentError(false);
      if (status.classList.contains("is-error")) status.hidden = true;
    });

    // A brochure needs no visit date
    function syncDate() {
      var checked = form.querySelector('input[name="enquiryType"]:checked');
      var noDate = !!checked && checked.value === "brochure";
      dateField.hidden = noDate;
      // The email field takes the date field's place, so the row has no gap
      form.classList.toggle("is-no-date", noDate);
    }
    form.addEventListener("change", function (e) {
      if (e.target.name === "enquiryType") syncDate();
    });
    syncDate();

    window.VedvanEnquiry.attach(form, {
      wrap: function (input) {
        return input.closest(".contact-field");
      },
      status: status,
      button: document.getElementById("contact-submit"),
      label: form.querySelector(".js-contact-submit-label"),
      source: "contact",
    });
  }

  /* ---------- FAQ accordion ----------
     Answers slide open and closed (css/contact.css: .contact-faq__a). Without JS, the `hidden` attribute in the
     HTML keeps the closed answers closed. A closed answer is `inert`, so its links can't be tabbed to. */
  var faq = document.querySelector(".js-faq");
  if (faq) {
    var refreshTimer;
    // The page gets taller or shorter: let the scroll animations re-measure once the slide ends
    function refreshScroll() {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(function () {
        if (window.ScrollTrigger) window.ScrollTrigger.refresh();
      }, 500);
    }

    function setOpen(button, answer, open) {
      button.setAttribute("aria-expanded", String(open));
      answer.classList.toggle("is-open", open);
      if (open) answer.removeAttribute("inert");
      else answer.setAttribute("inert", "");
    }

    faq.querySelectorAll(".contact-faq__q").forEach(function (button) {
      var answer = document.getElementById(button.getAttribute("aria-controls"));
      answer.hidden = false;
      setOpen(button, answer, button.getAttribute("aria-expanded") === "true");
      faq.classList.add("is-ready");

      button.addEventListener("click", function () {
        setOpen(button, answer, button.getAttribute("aria-expanded") !== "true");
        refreshScroll();
      });
    });
  }
})();
