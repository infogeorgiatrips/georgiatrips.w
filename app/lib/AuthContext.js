"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { whenIdle } from "./whenIdle";

const AuthContext = createContext(null);

// Firebase (auth + Firestore) is ~175 KB of compressed JavaScript, and most
// visitors of the public pages never sign in. It loads at once for someone who
// was signed in last time and on the account/admin pages; everyone else gets
// it when the page is idle, so it never delays the first render.
const loadFirebase = () => Promise.all([import("./firebase"), import("firebase/firestore")]);
const PUBLIC_PAGE = /^\/(ka|en|ru|tr|ar)(\/|$)/;

function needsAuthNow() {
  try {
    if (localStorage.getItem("gt_user_logged_in") === "true") return true;
  } catch (_) {}
  return !PUBLIC_PAGE.test(window.location.pathname);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = loading, null = logged out, object = logged in

  useEffect(() => {
    let cancelled = false;
    let unsubscribe = () => {};
    let cancelIdle = () => {};

    const start = async () => {
    const [{ auth, db, onAuthStateChanged }, { doc, getDoc, setDoc }] = await loadFirebase();
    if (cancelled) return;
    unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (cancelled) return;

      if (firebaseUser) {
        let isAdmin = false;
        try {
          // Admins carry an `admin` claim in their ID token (set by the
          // server, adminAuth.js). Reading it is local, so the admin panel
          // opens without waiting on, or spending, a Firestore read.
          const { claims } = await firebaseUser.getIdTokenResult();
          isAdmin = claims.admin === true;
        } catch (_) {}
        if (!isAdmin) try {
          const userRef = doc(db, "users", firebaseUser.uid);
          const userDoc = await getDoc(userRef);
          if (userDoc.exists()) {
            isAdmin = userDoc.data().isAdmin === true;
          } else {
            // Create user document if it does not exist
            await setDoc(userRef, {
              uid: firebaseUser.uid,
              email: firebaseUser.email || "",
              displayName: firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "",
              isAdmin: false,
              createdAt: new Date().toISOString(),
            });
          }
        } catch (e) {
          console.error("Error fetching/creating user data", e);
        }

        if (cancelled) return;

        // Add isAdmin to the user object
        const enhancedUser = Object.assign(firebaseUser, { isAdmin });
        setUser(enhancedUser);

        // Persist display name to localStorage for instant paint on next load
        try {
          const name = firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "";
          localStorage.setItem("gt_user_logged_in", "true");
          localStorage.setItem("gt_user_display_name", name);
          if (typeof document !== "undefined") {
            document.documentElement.setAttribute("data-auth", "in");
            document.documentElement.style.setProperty("--gt-user-name", JSON.stringify(name));
          }
        } catch (_) {}
      } else {
        setUser(null);
        if (typeof document !== "undefined") {
          document.documentElement.removeAttribute("data-auth");
          document.documentElement.style.removeProperty("--gt-user-name");
        }
        try {
          localStorage.removeItem("gt_user_logged_in");
          localStorage.removeItem("gt_user_display_name");
        } catch (_) {}
      }
    });
    };

    // A failed download (offline, blocked) means "not signed in", not a page
    // that waits forever.
    const run = () => start().catch((e) => {
      console.error("Auth failed to load:", e);
      if (!cancelled) setUser(null);
    });
    if (needsAuthNow()) run();
    else cancelIdle = whenIdle(run);

    return () => {
      cancelled = true;
      cancelIdle();
      unsubscribe();
    };
  }, []);

  const handleLogOut = async () => {
    try {
      const { logOut: fbLogOut } = await import("./firebase");
      await fbLogOut();
      setUser(null);
      if (typeof document !== "undefined") {
        document.documentElement.removeAttribute("data-auth");
        document.documentElement.style.removeProperty("--gt-user-name");
      }
      try {
        localStorage.removeItem("gt_user_logged_in");
        localStorage.removeItem("gt_user_display_name");
      } catch (_) {}
    } catch (e) {
      console.error("Logout error:", e);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading: user === undefined, logOut: handleLogOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
