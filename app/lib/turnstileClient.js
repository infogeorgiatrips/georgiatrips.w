// Browser side of Cloudflare Turnstile. getTurnstileToken("booking") returns a
// fresh single-use token for a form being sent, or null when Turnstile is not
// configured (no NEXT_PUBLIC_TURNSTILE_SITE_KEY) or could not run.
//
// The check takes seconds, so it starts when the visitor begins to fill in the
// form (warmTurnstile) and is usually done before they press the button. A
// token is used once: a retry gets a new one. The widget is "interaction-only":
// most visitors never see it; when Cloudflare wants a click, it appears at the
// bottom of the screen.
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
// Once the button is pressed: how long the check may still take by itself, and
// how long when Cloudflare has asked the visitor for a click.
const SILENT_WAIT_MS = 8_000;
const CLICK_WAIT_MS = 45_000;
// Tokens live 5 minutes; an older one is not sent.
const TOKEN_FRESH_MS = 4 * 60 * 1000;
// After a failure (script blocked) the next field does not start it again.
const RETRY_AFTER_MS = 30_000;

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

// Renders a widget of its own and removes it afterwards. `check` tells the
// waiting form what is going on: clicking (Cloudflare wants a click), cancel().
async function run(action, check) {
  let turnstile;
  try {
    turnstile = await loadScript();
  } catch (err) {
    console.warn("[turnstile]", err.message);
    return null;
  }
  if (check.cancelled) return null;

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
      check.cancel = () => resolve(null);
      widgetId = turnstile.render(holder, {
        sitekey: SITE_KEY,
        action,
        appearance: "interaction-only",
        callback: (token) => resolve(token),
        "before-interactive-callback": () => void (check.clicking = true),
        "error-callback": () => {
          resolve(null);
          return true;
        },
        "expired-callback": () => resolve(null),
        "timeout-callback": () => resolve(null),
      });
    });
  } catch (err) {
    console.warn("[turnstile]", err?.message || err);
    return null;
  } finally {
    try {
      if (widgetId !== null) turnstile.remove(widgetId);
    } catch (_) {}
    holder.remove();
  }
}

function begin(action) {
  const check = { action, at: 0, clicking: false, cancelled: false, cancel: () => {} };
  check.token = run(action, check).then((token) => {
    check.at = Date.now();
    check.failed = !token;
    return token;
  });
  return check;
}

let warm = null;
const usable = (check, action) => Boolean(check) && check.action === action && !check.failed && (!check.at || Date.now() - check.at < TOKEN_FRESH_MS);

/** Starts the check while the form is still being filled in. Safe to call often. */
export function warmTurnstile(action) {
  if (!SITE_KEY || typeof window === "undefined" || usable(warm, action)) return;
  if (warm?.failed && Date.now() - warm.at < RETRY_AFTER_MS) return;
  warm = begin(action);
}

export async function getTurnstileToken(action) {
  if (!SITE_KEY || typeof window === "undefined") return null;
  const check = usable(warm, action) ? warm : begin(action);
  warm = null;
  const started = Date.now();
  let timer;
  const givenUp = new Promise((resolve) => {
    timer = setInterval(() => {
      if (Date.now() - started > (check.clicking ? CLICK_WAIT_MS : SILENT_WAIT_MS)) resolve(null);
    }, 200);
  });
  const token = await Promise.race([check.token, givenUp]);
  clearInterval(timer);
  if (!token) {
    check.cancelled = true;
    check.cancel();
  }
  return token;
}
