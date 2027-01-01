// Google sign-in normally runs in a popup. Some browsers (mostly in-app and
// embedded ones) have no window.open, so there we redirect the page instead.

export function canOpenPopup(win) {
  return typeof win?.open === "function";
}

// A redirect sign-in only survives third-party storage blocking when the auth
// handler is on the app's own domain (next.config.mjs proxies /__/auth there).
// That domain's /__/auth/handler must be an authorized redirect URI in Google
// Cloud. Popups keep the default Firebase domain, which needs no such setup.
export function pickAuthDomain(win, firebaseDomain) {
  if (!win || canOpenPopup(win) || win.location.protocol !== "https:") {
    return firebaseDomain;
  }
  return win.location.host;
}

export function googleSignInErrorMessage(error, host) {
  switch (error?.code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "";
    case "auth/popup-blocked":
      return "Your browser blocked the Google window. Allow pop-ups for this site and try again.";
    case "auth/unauthorized-domain":
      return `Google sign-in isn't enabled for ${host} yet.`;
    default:
      return error?.message || "Google sign-in failed.";
  }
}
