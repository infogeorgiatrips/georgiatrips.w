// Browser side of Cloudflare Turnstile. getTurnstileToken("booking") returns a
// fresh single-use token just before a form is sent, or null when Turnstile is
// not configured (no NEXT_PUBLIC_TURNSTILE_SITE_KEY) or could not run.
//
// Each call renders its own widget and removes it afterwards, so a retry always
// gets a new token (tokens are single-use). The widget is "interaction-only":
// most visitors never see it; when Cloudflare wants a click, it appears at the
// bottom of the screen.
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const TOKEN_WAIT_MS = 45_000;

let scriptPromise = null;

function loadScript() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("turnstile script failed to load"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export async function getTurnstileToken(action) {
  if (!SITE_KEY || typeof window === "undefined") return null;
  let turnstile;
  try {
    turnstile = await loadScript();
  } catch (err) {
    console.warn("[turnstile]", err.message);
    return null;
  }

  const holder = document.createElement("div");
  holder.setAttribute("data-turnstile-holder", action);
  Object.assign(holder.style, {
    position: "fixed",
    left: "50%",
    bottom: "16px",
    transform: "translateX(-50%)",
    zIndex: "2147483000",
  });
  document.body.appendChild(holder);

  let widgetId = null;
  try {
    return await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), TOKEN_WAIT_MS);
      const done = (value) => {
        clearTimeout(timer);
        resolve(value);
      };
      widgetId = turnstile.render(holder, {
        sitekey: SITE_KEY,
        action,
        appearance: "interaction-only",
        callback: (token) => done(token),
        "error-callback": () => {
          done(null);
          return true;
        },
        "expired-callback": () => done(null),
        "timeout-callback": () => done(null),
      });
    });
  } finally {
    try {
      if (widgetId !== null) turnstile.remove(widgetId);
    } catch (_) {}
    holder.remove();
  }
}
