// Welcome intro and in-site page transitions.
// The overlay markup and its initial state come from the HTML/CSS (painted before this runs);
// the inline <head> script decides whether this load is an intro (`is-intro`) or an arrival (`is-transitioning`).
(() => {
  const CONFIG = {
    storage: { intro: "vedvan:intro", transition: "vedvan:transition" },
    // Times in seconds. `maxWait` caps how long the reveal waits for fonts and the hero image.
    intro: { logo: 1.1, line: 0.8, hold: 0.25, maxWait: 1.2 },
    arrive: { hold: 0.15, maxWait: 0.8 },
    // `gap`: how far the deep layer trails the green one
    exit: { brand: 0.5, layers: 1.1, gap: 0.14, after: 0.2, heroScale: 1.05, heroDuration: 1.8 },
    leave: { layers: 0.85, gap: 0.12, brand: 0.45 },
    // Long, soft curves: no snap at either end
    ease: {
      inOut: "cubic-bezier(0.76, 0, 0.24, 1)",
      out: "cubic-bezier(0.16, 1, 0.3, 1)",
      in: "cubic-bezier(0.7, 0, 0.84, 0)",
    },
    reduced: { fade: 0.35, hold: 0.3 },
    // The CSS failsafe hides an untouched overlay 4s after load; past this point, leave it to CSS
    takeoverLimit: 3.5,
    watchdog: 6,
    leaveTimeout: 8,
  };

  const root = document.documentElement;
  const overlay = document.querySelector(".js-page-transition");
  if (!overlay) return;

  // [green accent layer, deep layer]: the deep one sits on top
  const layers = [...overlay.querySelectorAll(".page-transition__layer")];
  const accentLayer = layers[0];
  const deepLayer = layers[1];
  const logo = overlay.querySelector(".page-transition__logo");
  const glow = overlay.querySelector(".page-transition__glow");
  const line = overlay.querySelector(".page-transition__line");
  const brandParts = [logo, glow, line].filter(Boolean);
  // Web Animations on transform/opacity only: they run on the compositor, so the motion stays smooth
  // while the new page is busy starting its own scripts (GSAP tweens and blur filters stuttered here)
  const canAnimate = typeof overlay.animate === "function";
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const storage = {
    get: (key) => { try { return sessionStorage.getItem(key); } catch { return null; } },
    set: (key, value) => { try { sessionStorage.setItem(key, value); } catch {} },
    remove: (key) => { try { sessionStorage.removeItem(key); } catch {} },
  };

  const delay = (s) => new Promise((resolve) => setTimeout(resolve, s * 1000));
  const nextFrames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  // Every running animation, so finish() can drop them all at once
  let animations = [];
  function play(el, keyframes, { duration, delay: wait = 0, easing = CONFIG.ease.out } = {}) {
    if (!el) return Promise.resolve();
    const a = el.animate(keyframes, { duration: duration * 1000, delay: wait * 1000, easing, fill: "both" });
    animations.push(a);
    return a.finished.catch(() => {});
  }
  // Off-screen positions: one viewport plus the curved edge, so the curve fully clears the screen
  const BELOW = "translateY(calc(100% + 22vh))";
  const ABOVE = "translateY(calc(-100% - 22vh))";
  const COVER = "translateY(0)";

  let run = 0; // bumped on every start/finish so stale async steps bail out
  let busy = false;
  let watchdog = null;

  // Scrolling is blocked only while the overlay is up; capture on window runs before Lenis sees the event
  const scrollKeys = new Set([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
  const blockScroll = (e) => {
    if (e.type === "keydown" && !scrollKeys.has(e.key)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const setInputLocked = (locked) => {
    const method = locked ? "addEventListener" : "removeEventListener";
    ["wheel", "touchmove", "keydown"].forEach((type) => window[method](type, blockScroll, { capture: true, passive: false }));
  };

  function start(timeoutSeconds, onTimeout = finish) {
    run += 1;
    busy = true;
    overlay.classList.add("is-controlled");
    setInputLocked(true);
    clearTimeout(watchdog);
    watchdog = setTimeout(onTimeout, timeoutSeconds * 1000);
    return run;
  }

  function finish() {
    run += 1;
    clearTimeout(watchdog);
    animations.forEach((a) => a.cancel());
    animations = [];
    brandParts.forEach((el) => el.style.removeProperty("opacity"));
    overlay.classList.remove("is-active", "is-controlled");
    root.classList.remove("is-intro", "is-transitioning");
    setInputLocked(false);
    busy = false;
  }

  // Fonts and the page's priority image (the hero), capped so a slow network never holds the intro
  function pageReady(maxWait) {
    const hero = document.querySelector('img[fetchpriority="high"]:not(.page-transition__logo)');
    const tasks = [document.fonts?.ready, hero?.decode?.().catch(() => {})].filter(Boolean);
    return Promise.race([Promise.all(tasks), delay(maxWait)]);
  }

  function brandIn() {
    const { logo: duration, line: lineDuration } = CONFIG.intro;
    if (prefersReducedMotion) {
      return Promise.all(brandParts.map((el) => play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: CONFIG.reduced.fade })));
    }
    return Promise.all([
      play(logo, [{ opacity: 0, transform: "translateY(10px) scale(0.95)" }, { opacity: 1, transform: "none" }], { duration }),
      play(glow, [{ opacity: 0, transform: "scale(0.85)" }, { opacity: 1, transform: "none" }], { duration: duration * 1.3 }),
      play(line, [{ opacity: 0, transform: "scaleX(0)" }, { opacity: 1, transform: "scaleX(1)" }], {
        duration: lineDuration,
        delay: duration - lineDuration * 0.6,
        easing: CONFIG.ease.inOut,
      }),
    ]);
  }

  // Brand drifts up and fades, then the curtain sweeps up and away: the deep layer first, uncovering
  // the green layer, which follows it off the top
  async function reveal() {
    if (prefersReducedMotion) {
      await play(overlay, [{ opacity: 1 }, { opacity: 0 }], { duration: CONFIG.reduced.fade, easing: "ease-in-out" });
      finish();
      return;
    }

    const { brand, layers: duration, gap, after, heroScale, heroDuration } = CONFIG.exit;
    const hero = document.querySelector(".js-hero-image");
    if (hero && hero.getBoundingClientRect().bottom > 0) {
      // `scale` (not transform), so it adds to any transform the page's own scripts give the hero
      const a = hero.animate([{ scale: heroScale }, { scale: 1 }], {
        duration: heroDuration * 1000,
        delay: (after + duration * 0.25) * 1000,
        easing: CONFIG.ease.out,
        fill: "backwards",
      });
      a.finished.catch(() => {});
    }

    play(logo, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-16px) scale(1.02)" }], { duration: brand, easing: CONFIG.ease.in });
    play(line, [{ opacity: 1, transform: "scaleX(1)" }, { opacity: 0, transform: "scaleX(0)" }], { duration: brand * 0.9, easing: CONFIG.ease.in });
    play(glow, [{ opacity: 1 }, { opacity: 0 }], { duration: brand, easing: "ease-in" });
    play(deepLayer, [{ transform: COVER }, { transform: ABOVE }], { duration, delay: after, easing: CONFIG.ease.inOut });
    await play(accentLayer, [{ transform: COVER }, { transform: ABOVE }], { duration, delay: after + gap, easing: CONFIG.ease.inOut });
    finish();
  }

  async function enter(mode) {
    const id = start(CONFIG.watchdog);
    const settings = mode === "intro" ? CONFIG.intro : CONFIG.arrive;
    const ready = pageReady(settings.maxWait);

    if (mode === "intro") {
      storage.set(CONFIG.storage.intro, "1");
      await Promise.race([logo.decode?.().catch(() => {}), delay(0.6)]);
      if (id !== run) return;
      await brandIn();
    }
    if (id !== run) return;

    await Promise.all([delay(prefersReducedMotion ? CONFIG.reduced.hold : settings.hold), ready]);
    // Let the page paint its first frames before the curtain moves
    await nextFrames();
    if (id !== run) return;
    reveal();
  }

  // Cover the page, then navigate; the destination page plays the matching reveal
  function leave(url) {
    if (busy) return;
    overlay.classList.add("is-active");
    start(CONFIG.leaveTimeout, () => {
      storage.remove(CONFIG.storage.transition);
      finish();
    });
    storage.set(CONFIG.storage.transition, String(Date.now()));

    const go = () => window.location.assign(url);
    if (prefersReducedMotion) {
      brandParts.forEach((el) => (el.style.opacity = "1"));
      play(overlay, [{ opacity: 0 }, { opacity: 1 }], { duration: CONFIG.reduced.fade }).then(go);
      return;
    }

    // The green layer sweeps up from below with its curved edge, the deep layer follows and covers it
    const { layers: duration, gap, brand } = CONFIG.leave;
    const coveredAt = duration + gap;
    play(accentLayer, [{ transform: BELOW }, { transform: COVER }], { duration, easing: CONFIG.ease.inOut });
    play(deepLayer, [{ transform: BELOW }, { transform: COVER }], { duration, delay: gap, easing: CONFIG.ease.inOut });
    play(logo, [{ opacity: 0, transform: "translateY(10px) scale(0.96)" }, { opacity: 1, transform: "none" }], { duration: brand, delay: coveredAt - 0.3 });
    play(glow, [{ opacity: 0 }, { opacity: 1 }], { duration: brand, delay: coveredAt - 0.3 });
    play(line, [{ opacity: 0, transform: "scaleX(0)" }, { opacity: 1, transform: "scaleX(1)" }], {
      duration: brand,
      delay: coveredAt - 0.2,
      easing: CONFIG.ease.inOut,
    });
    delay(coveredAt + 0.25).then(go);
  }

  const samePage = (url) => {
    const path = (p) => p.replace(/\/index\.html?$/, "/");
    return path(url.pathname) === path(window.location.pathname) && url.search === window.location.search;
  };

  function onLinkClick(e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest?.("a[href]");
    if (!link || link.hasAttribute("download") || link.dataset.transition === "off") return;
    if (link.target && link.target !== "_self") return;

    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin || !/^https?:$/.test(url.protocol) || samePage(url) || busy) return;

    e.preventDefault();
    leave(url.href);
  }

  // Restored from the back/forward cache mid-transition: drop the cover
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    storage.remove(CONFIG.storage.transition);
    if (busy || overlay.classList.contains("is-active")) finish();
  });

  const mode = root.classList.contains("is-intro") ? "intro" : root.classList.contains("is-transitioning") ? "arrive" : null;
  storage.remove(CONFIG.storage.transition);

  if (!canAnimate) {
    if (mode) finish();
    return;
  }

  document.addEventListener("click", onLinkClick);

  if (mode) {
    if (performance.now() > CONFIG.takeoverLimit * 1000) finish();
    else enter(mode);
  }
})();
