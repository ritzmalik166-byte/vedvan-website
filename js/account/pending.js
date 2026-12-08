/* "Waiting for approval" page. Moves to the dashboard as soon as an admin approves the user. */
(function () {
  var A = window.VedvanAuth;
  var alertEl = document.getElementById("alert");
  var checkBtn = document.getElementById("check");

  if (!A.getToken()) return A.go("login");

  async function check(manual) {
    if (manual) A.setLoading(checkBtn, true);
    try {
      var res = await A.request("GET", "/auth/me");
      if (res.next === "dashboard") return A.go("dashboard");

      document.getElementById("name").textContent = res.user.fullName;
      document.getElementById("email").textContent = res.user.email;
      document.getElementById("loader").hidden = true;
      document.getElementById("page").hidden = false;
      if (manual) A.showAlert(alertEl, "Still waiting for an admin. We'll let you know.", "info");
    } catch (err) {
      if (err.code === "ACCOUNT_BLOCKED") {
        A.clearToken();
        document.getElementById("loader").textContent = err.message;
        return;
      }
      if (err.status !== 401) A.showAlert(alertEl, err.message);
    } finally {
      if (manual) A.setLoading(checkBtn, false);
    }
  }

  checkBtn.addEventListener("click", function () {
    check(true);
  });
  document.getElementById("logout").addEventListener("click", A.logout);

  check(false);
  setInterval(function () {
    if (!document.hidden) check(false);
  }, 30000);
})();
