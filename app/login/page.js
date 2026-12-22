"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import CouponTicket from "../components/CouponTicket";
import { useAuth } from "../lib/AuthContext";
import { useLanguage } from "../lib/i18n/LanguageContext";
import { useCoupon } from "../lib/CouponContext";
import {
  signInWithGoogle,
  signInWithFacebook,
  completeFacebookRedirect,
  signUpWithEmail,
  signInWithEmail,
  resetPassword,
} from "../lib/firebase";

// ── Icons ─────────────────────────────────────────────────────
const GoogleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
  </svg>
);

const FacebookIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

// ── Error codes → Localized messages ──────────────────────────
function getErrorMessage(code, t) {
  const map = {
    "auth/email-already-in-use": t("loginPage.authErrors.alreadyInUse"),
    "auth/invalid-email": t("loginPage.authErrors.invalidEmail"),
    "auth/weak-password": t("loginPage.authErrors.weakPassword"),
    "auth/user-not-found": t("loginPage.authErrors.userNotFound"),
    "auth/wrong-password": t("loginPage.authErrors.wrongPassword"),
    "auth/too-many-requests": t("loginPage.authErrors.tooManyRequests"),
    "auth/popup-closed-by-user": t("loginPage.authErrors.popupClosed"),
    "auth/popup-blocked": t("loginPage.authErrors.popupBlocked"),
    "auth/account-exists-with-different-credential": t("loginPage.authErrors.accountDifferentCredential"),
    "auth/email-not-verified": t("loginPage.authErrors.emailNotVerified"),
    "auth/invalid-credential": t("loginPage.authErrors.invalidCredential"),
  };
  // Unmapped codes stay visible so a customer's screenshot says what failed.
  return map[code] || `${t("loginPage.authErrors.defaultError")}${code ? ` (${code})` : ""}`;
}

// ── Main Component ────────────────────────────────────────────
export default function LoginPage() {
  const { t, lang } = useLanguage();
  const [tab, setTab] = useState("signin"); // "signin" | "signup"
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Sign In fields
  const [siEmail, setSiEmail] = useState("");
  const [siPassword, setSiPassword] = useState("");

  // Sign Up fields
  const [suName, setSuName] = useState("");
  const [suEmail, setSuEmail] = useState("");
  const [suPassword, setSuPassword] = useState("");

  const { user, logOut } = useAuth() ?? {};
  const { claimWelcomeCoupon } = useCoupon();
  const router = useRouter();
  const searchParams = useSearchParams();
  // Where to go after signing in: ?next=/en/tours/x sends the visitor back to
  // the tour they were booking. Same-site paths only.
  const nextParam = searchParams?.get("next") || "";
  const afterSignIn = nextParam.startsWith("/") && !nextParam.startsWith("//") && !nextParam.includes("\\") ? nextParam : "/";

  useEffect(() => {
    const tabParam = searchParams?.get("tab");
    if (tabParam === "signup" || tabParam === "signin") {
      setTab(tabParam);
    }
  }, [searchParams]);

  // Back from Facebook after a full-page redirect (phones): finish the sign-in.
  // No cancellation guard: the first call consumes the token from the URL, so
  // a Strict Mode re-run finds nothing and the first call must report back.
  useEffect(() => {
    completeFacebookRedirect()
      .then((redirected) => {
        if (!redirected) return;
        claimWelcomeCoupon();
        setSuccess(t("loginPage.welcomeRedirect"));
        setTimeout(() => router.push(afterSignIn), 900);
      })
      .catch((e) => setError(getErrorMessage(e.code, t)));
    // Runs once per page load: the token is removed from the URL on first read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Loading state while checking Firebase auth session
  if (user === undefined) {
    return (
      <>
        <Navbar />
        <main className="login-page-wrap">
          <div className="login-card" style={{ minHeight: "340px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "1rem" }}>
            <div style={{ width: "42px", height: "42px", border: "3.5px solid rgba(41,178,183,0.2)", borderTopColor: "var(--teal)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
            <p style={{ color: "var(--text-mute)", fontSize: "0.95rem", fontWeight: 600 }}>{t("common.loading") || "იტვირთება..."}</p>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  // If already logged in, show profile view (handled below)
  const isLoggedIn = !!user;

  const showError = (msg) => { setError(msg); setSuccess(""); };
  const showSuccess = (msg) => { setSuccess(msg); setError(""); };

  // ── Social ──────────────────────────────────────────────────
  async function handleGoogle() {
    setLoading(true);
    setError("");
    try {
      await signInWithGoogle();
      claimWelcomeCoupon();
      showSuccess(t("loginPage.welcomeRedirect"));
      setTimeout(() => router.push(afterSignIn), 900);
    } catch (e) {
      showError(getErrorMessage(e.code, t));
    } finally {
      setLoading(false);
    }
  }

  async function handleFacebook() {
    setLoading(true);
    setError("");
    try {
      const facebookUser = await signInWithFacebook();
      // null: the tab is navigating to Facebook; completeFacebookRedirect()
      // finishes the sign-in when Facebook sends the visitor back here.
      if (!facebookUser) return;
      claimWelcomeCoupon();
      showSuccess(t("loginPage.welcomeRedirect"));
      setTimeout(() => router.push(afterSignIn), 900);
    } catch (e) {
      showError(getErrorMessage(e.code, t));
    } finally {
      setLoading(false);
    }
  }

  // ── Sign In ─────────────────────────────────────────────────
  async function handleSignIn(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await signInWithEmail(siEmail, siPassword);
      claimWelcomeCoupon();
      showSuccess(t("loginPage.welcomeRedirect"));
      setTimeout(() => router.push(afterSignIn), 900);
    } catch (e) {
      showError(getErrorMessage(e.code, t));
    } finally {
      setLoading(false);
    }
  }

  // ── Sign Up ─────────────────────────────────────────────────
  async function handleSignUp(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await signUpWithEmail(suEmail, suPassword, suName);
      claimWelcomeCoupon();
      showSuccess(t("loginPage.accountCreatedVerify"));
      setTimeout(() => setTab("signin"), 3000);
    } catch (e) {
      showError(getErrorMessage(e.code, t));
    } finally {
      setLoading(false);
    }
  }

  // ── Password Reset ──────────────────────────────────────────
  async function handleForgot(e) {
    e.preventDefault();
    if (!siEmail.trim()) { showError(t("loginPage.enterEmailFirst")); return; }
    setLoading(true);
    try {
      await resetPassword(siEmail);
      showSuccess(t("loginPage.resetEmailSent"));
    } catch (e) {
      showError(t("loginPage.resetEmailFailed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Navbar />
      <main className="login-page-wrap">
        <div className="login-card">

          {/* ── Logged-in profile view ── */}
          {isLoggedIn ? (
            <div className="lp-profile">
              <div className="lp-signed-badge">{t("loginPage.signedInBadge")}</div>
              <img
                src={
                  user.photoURL ||
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(user.displayName || "User")}&background=29b2b7&color=fff&size=80`
                }
                alt={t("loginPage.profile")}
                className="lp-avatar"
                width={80}
                height={80}
                onError={(e) => {
                  e.currentTarget.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(user.displayName || "User")}&background=29b2b7&color=fff&size=80`;
                }}
              />
              <div className="lp-username">{user.displayName || user.email?.split("@")[0]}</div>
              <div className="lp-useremail">{user.email}</div>

              {/* ── User's 10% Discount Coupon Card ── */}
              <div className="lp-coupon-section" style={{ width: "100%", marginTop: "1.5rem", textAlign: "left" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.75rem" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "1.2rem" }}>🎟️</span>
                    <strong style={{ fontSize: "1.05rem", color: "var(--text-dark)" }}>
                      {t("coupon.myCouponsTitle") || "ჩემი ფასდაკლების კუპონი"}
                    </strong>
                  </div>
                  <span style={{ fontSize: "0.78rem", fontWeight: 700, padding: "3px 8px", background: "rgba(41,178,183,0.12)", color: "var(--teal)", borderRadius: "12px" }}>
                    10% OFF
                  </span>
                </div>

                <CouponTicket
                  code="WELCOME10"
                  discountPercent={10}
                  isUsed={false}
                  showCopy={true}
                  showUseBtn={true}
                  onUse={() => router.push(`/${lang}/tours`)}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%", marginTop: "1.5rem" }}>
                <div style={{ display: "flex", gap: "10px", width: "100%" }}>
                  <Link href="/coupons" className="lp-social-btn" style={{ flex: 1, margin: 0, textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                    🎟️ {t("nav.coupons") || "კუპონები"}
                  </Link>
                  <Link href={`/${lang}/tours`} className="lp-btn-primary" style={{ flex: 1, margin: 0, display: "inline-flex", justifyContent: "center", alignItems: "center", textDecoration: "none" }}>
                    {t("loginPage.exploreTours") || "ტურები"}
                  </Link>
                </div>

                {user.isAdmin && (
                  <Link href="/admin" className="lp-social-btn" style={{ width: "100%", margin: 0, textDecoration: "none", borderColor: "var(--teal)", color: "var(--teal)", fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                    ⚙️ {t("nav.admin") || "ადმინ პანელი"}
                  </Link>
                )}

                <button
                  type="button"
                  className="lp-social-btn"
                  style={{ width: "100%", margin: 0, color: "#dc2626", borderColor: "rgba(220, 38, 38, 0.25)", cursor: "pointer" }}
                  onClick={async () => {
                    await logOut?.();
                    router.push(`/${lang}`);
                  }}
                >
                  {t("nav.logout") || "გამოსვლა"}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* ── Logo + headline ── */}
              <div className="lp-logo">
                <Image src="/logo.webp" alt="GeorgiaTrips" width={64} height={64} style={{ objectFit: "contain" }} />
              </div>
              <h1 className="lp-title">{t("loginPage.welcomeTitle")}</h1>
              <p className="lp-subtitle">{t("loginPage.welcomeSubtitle")}</p>

              {/* ── Alerts ── */}
              {error && <div className="lp-alert lp-alert-error" role="alert">{error}</div>}
              {success && <div className="lp-alert lp-alert-success" role="status">{success}</div>}

              {/* ── Tabs ── */}
              <div className="lp-tabs" role="tablist">
                <button
                  role="tab"
                  aria-selected={tab === "signin"}
                  className={`lp-tab ${tab === "signin" ? "active" : ""}`}
                  onClick={() => { setTab("signin"); setError(""); setSuccess(""); }}
                >
                  {t("loginPage.tabSignIn")}
                </button>
                <button
                  role="tab"
                  aria-selected={tab === "signup"}
                  className={`lp-tab ${tab === "signup" ? "active" : ""}`}
                  onClick={() => { setTab("signup"); setError(""); setSuccess(""); }}
                >
                  {t("loginPage.tabSignUp")}
                </button>
              </div>

              {/* ── SIGN IN panel ── */}
              {tab === "signin" && (
                <div className="lp-panel">
                  <button className="lp-social-btn" onClick={handleGoogle} disabled={loading}>
                    <GoogleIcon /> {t("loginPage.googleSignIn")}
                  </button>
                  <button className="lp-social-btn lp-social-fb" onClick={handleFacebook} disabled={loading}>
                    <FacebookIcon /> {t("loginPage.facebookSignIn")}
                  </button>

                  <div className="lp-divider"><span>{t("loginPage.orWithEmail")}</span></div>

                  <form onSubmit={handleSignIn} className="lp-form">
                    <div className="lp-field">
                      <label htmlFor="si-email">{t("loginPage.emailLabel")}</label>
                      <input
                        id="si-email"
                        type="email"
                        placeholder={t("loginPage.emailPlaceholder")}
                        value={siEmail}
                        onChange={(e) => setSiEmail(e.target.value)}
                        required
                        autoComplete="email"
                      />
                    </div>
                    <div className="lp-field">
                      <label htmlFor="si-password">{t("loginPage.passwordLabel")}</label>
                      <input
                        id="si-password"
                        type="password"
                        placeholder={t("loginPage.passwordPlaceholder")}
                        value={siPassword}
                        onChange={(e) => setSiPassword(e.target.value)}
                        required
                        autoComplete="current-password"
                      />
                    </div>
                    <button type="submit" className="lp-btn-primary" disabled={loading}>
                      {loading ? t("common.loading") : t("loginPage.signInBtn")}
                    </button>
                  </form>

                  <div className="lp-forgot">
                    <button onClick={handleForgot} disabled={loading} type="button">
                      {t("loginPage.forgotPassword")}
                    </button>
                  </div>
                </div>
              )}

              {/* ── SIGN UP panel ── */}
              {tab === "signup" && (
                <div className="lp-panel">
                  <button className="lp-social-btn" onClick={handleGoogle} disabled={loading}>
                    <GoogleIcon /> {t("loginPage.googleSignUp")}
                  </button>
                  <button className="lp-social-btn lp-social-fb" onClick={handleFacebook} disabled={loading}>
                    <FacebookIcon /> {t("loginPage.facebookSignUp")}
                  </button>

                  <div className="lp-divider"><span>{t("loginPage.orWithEmail")}</span></div>

                  <form onSubmit={handleSignUp} className="lp-form">
                    <div className="lp-field">
                      <label htmlFor="su-name">{t("loginPage.fullNameLabel")}</label>
                      <input
                        id="su-name"
                        type="text"
                        placeholder={t("loginPage.fullNamePlaceholder")}
                        value={suName}
                        onChange={(e) => setSuName(e.target.value)}
                        required
                        autoComplete="name"
                      />
                    </div>
                    <div className="lp-field">
                      <label htmlFor="su-email">{t("loginPage.emailLabel")}</label>
                      <input
                        id="su-email"
                        type="email"
                        placeholder={t("loginPage.emailPlaceholder")}
                        value={suEmail}
                        onChange={(e) => setSuEmail(e.target.value)}
                        required
                        autoComplete="email"
                      />
                    </div>
                    <div className="lp-field">
                      <label htmlFor="su-password">{t("loginPage.passwordLabel")}</label>
                      <input
                        id="su-password"
                        type="password"
                        placeholder={t("loginPage.passwordMinPlaceholder")}
                        value={suPassword}
                        onChange={(e) => setSuPassword(e.target.value)}
                        required
                        minLength={6}
                        autoComplete="new-password"
                      />
                    </div>
                    <button type="submit" className="lp-btn-primary" disabled={loading}>
                      {loading ? t("common.loading") : t("loginPage.signUpBtn")}
                    </button>
                  </form>
                </div>
              )}

              {/* ── Footer note ── */}
              <p className="lp-footer-note">
                {t("loginPage.termsNoticePre")}
                <Link href={`/${lang}/terms`}>{t("loginPage.terms")}</Link>
                {t("loginPage.termsAnd")}
                <Link href={`/${lang}/privacy-policy`}>{t("loginPage.privacy")}</Link>.
              </p>
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
