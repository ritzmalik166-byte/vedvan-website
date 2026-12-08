/* Login, sign-up and email verification pages. Needs js/account/api.js. */
(function () {
  var A = window.VedvanAuth;
  var page = document.body.getAttribute("data-page");
  var alertEl = document.getElementById("alert");
  A.initPasswordToggles();

  // Already logged in? (auto-login using the saved 7-day token)
  if ((page === "login" || page === "signup") && A.getToken()) {
    A.request("GET", "/auth/me")
      .then(function (res) {
        A.routeAfterAuth(res.next);
      })
      .catch(function () {
        A.clearToken();
      });
  }

  /* ---------------- Login ---------------- */
  if (page === "login") {
    var params = new URLSearchParams(location.search);
    if (params.get("reason") === "session") A.showAlert(alertEl, "Your session has ended. Please log in again.", "info");
    if (params.get("verified") === "1") A.showAlert(alertEl, "Email verified. Log in to continue.", "success");

    var form = document.getElementById("login-form");
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var data = A.formData(form);
      if (!data.identifier || !data.password) return A.showAlert(alertEl, "Please enter your email/username and password.");

      var btn = form.querySelector("button[type=submit]");
      A.setLoading(btn, true);
      A.showAlert(alertEl, "");
      try {
        var res = await A.request("POST", "/auth/login", { identifier: data.identifier.trim(), password: data.password });
        A.setToken(res.token);
        A.routeAfterAuth(res.next);
      } catch (err) {
        if (err.code === "EMAIL_NOT_VERIFIED") {
          A.pendingEmail.set((err.data.details && err.data.details.email) || data.identifier);
          A.go("verify");
          return;
        }
        A.showAlert(alertEl, err.message);
        A.setLoading(btn, false);
      }
    });
  }

  /* ---------------- Sign-up (step 1) ---------------- */
  if (page === "signup") {
    var signupForm = document.getElementById("signup-form");
    signupForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var data = A.formData(signupForm);

      signupForm.querySelectorAll("input").forEach(function (i) {
        i.removeAttribute("aria-invalid");
      });
      var invalid = Array.prototype.find.call(signupForm.querySelectorAll("input"), function (i) {
        return !i.checkValidity();
      });
      if (invalid) {
        invalid.setAttribute("aria-invalid", "true");
        invalid.focus();
        var label = signupForm.querySelector('label[for="' + invalid.id + '"]');
        return A.showAlert(alertEl, "Please check: " + (label ? label.firstChild.textContent.trim() : invalid.name));
      }
      if (data.password !== data.confirmPassword) {
        document.getElementById("confirmPassword").setAttribute("aria-invalid", "true");
        return A.showAlert(alertEl, "Passwords don't match.");
      }

      var btn = signupForm.querySelector("button[type=submit]");
      A.setLoading(btn, true);
      A.showAlert(alertEl, "");
      try {
        var res = await A.request("POST", "/auth/register", {
          fullName: data.fullName.trim(),
          userName: data.userName.trim(),
          email: data.email.trim(),
          phone: data.phone.trim() || undefined,
          password: data.password,
        });
        A.pendingEmail.set(res.email);
        A.go("verify");
      } catch (err) {
        A.showAlert(alertEl, err.message);
        A.setLoading(btn, false);
      }
    });
  }

  /* ---------------- Verify email (step 2) ---------------- */
  if (page === "verify") {
    var email = A.pendingEmail.get();
    var emailField = document.getElementById("email-field");
    var emailInput = document.getElementById("email");
    var otpInput = document.getElementById("otp");
    var resendBtn = document.getElementById("resend");
    var timerEl = document.getElementById("resend-timer");

    if (email) {
      document.getElementById("email-label").textContent = email;
    } else {
      emailField.hidden = false; // opened directly: ask for the email
    }
    otpInput.focus();

    otpInput.addEventListener("input", function () {
      otpInput.value = otpInput.value.replace(/\D/g, "").slice(0, 6);
    });

    var verifyForm = document.getElementById("verify-form");
    verifyForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var addr = email || emailInput.value.trim();
      if (!addr) return A.showAlert(alertEl, "Please enter your email.");
      if (!/^\d{6}$/.test(otpInput.value)) return A.showAlert(alertEl, "Enter the 6-digit code from the email.");

      var btn = verifyForm.querySelector("button[type=submit]");
      A.setLoading(btn, true);
      A.showAlert(alertEl, "");
      try {
        var res = await A.request("POST", "/auth/verify-email", { email: addr, otp: otpInput.value });
        A.pendingEmail.clear();
        A.setToken(res.token);
        A.routeAfterAuth(res.next); // → pending approval page
      } catch (err) {
        if (err.code === "ALREADY_VERIFIED") return A.go("login", { verified: "1" });
        A.showAlert(alertEl, err.message);
        A.setLoading(btn, false);
        otpInput.select();
      }
    });

    var cooldown = 0;
    var timer;
    function startCooldown(seconds) {
      cooldown = seconds;
      resendBtn.disabled = true;
      clearInterval(timer);
      timer = setInterval(function () {
        cooldown -= 1;
        timerEl.textContent = cooldown > 0 ? "(" + cooldown + "s)" : "";
        if (cooldown <= 0) {
          clearInterval(timer);
          resendBtn.disabled = false;
        }
      }, 1000);
      timerEl.textContent = "(" + seconds + "s)";
    }
    startCooldown(60);

    resendBtn.addEventListener("click", async function () {
      var addr = email || emailInput.value.trim();
      if (!addr) return A.showAlert(alertEl, "Please enter your email.");
      try {
        var res = await A.request("POST", "/auth/resend-otp", { email: addr });
        A.showAlert(alertEl, res.message, "success");
        startCooldown(60);
      } catch (err) {
        A.showAlert(alertEl, err.message);
        if (err.data && err.data.details && err.data.details.retryAfter) startCooldown(err.data.details.retryAfter);
      }
    });
  }
})();
