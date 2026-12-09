// 404 page, like a Next.js not-found page: the address bar keeps the URL the visitor asked for.
// Vercel and the dev server already serve 404.html at the missing URL. When an article page finds no article
// (js/blog/blog.js), it remembers the URL and moves here; this puts that URL back.
(() => {
  const KEY = "vedvan:404";
  let missing = null;
  try {
    missing = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }

  if (missing && /^\/(?!\/)/.test(missing) && /\/404(\.html)?$/.test(location.pathname)) {
    history.replaceState(null, "", missing);
  }

  const shown = location.pathname + location.search;
  const pathEl = document.querySelector(".js-not-found-path");
  if (pathEl && !/^\/404(\.html)?$/.test(location.pathname)) {
    pathEl.textContent = shown;
    pathEl.hidden = false;
  }
})();
