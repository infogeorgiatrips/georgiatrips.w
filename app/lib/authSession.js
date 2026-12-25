// Can someone be signed in on this device? Answered without loading Firebase,
// which keeps its session in localStorage (browserLocalPersistence in
// firebase.js) under this key.
export const SESSION_KEY = "firebase:authUser:";

export function mayBeSignedIn() {
  try {
    return (
      localStorage.getItem("gt_user_logged_in") === "true" ||
      Object.keys(localStorage).some((key) => key.startsWith(SESSION_KEY))
    );
  } catch (_) {
    return false; // Storage is blocked, so no session can be kept either.
  }
}
