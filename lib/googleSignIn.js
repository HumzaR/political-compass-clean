// Google sign-in normally runs in a popup. Some browsers have no window.open
// (in-app ones, or an extension removed it), so there we redirect instead.

export function canOpenPopup(win) {
  return typeof win?.open === "function";
}

// Hosts that run sign-in through their own /__/auth handler, which next.config.mjs
// proxies to Firebase. Browsers that partition third-party storage silently drop
// a redirect sign-in handled on any other domain. Before adding a host, add it to
// Firebase's authorized domains and add https://<host>/__/auth/handler to the
// Google OAuth client's redirect URIs, or Google rejects the sign-in.
const SELF_HANDLED_HOSTS = ["political-compass-app-tlgp.vercel.app"];

// Depends only on the host: extensions can remove window.open after this runs,
// so whether a popup is possible isn't known until the button is clicked.
export function pickAuthDomain(host, firebaseDomain) {
  return SELF_HANDLED_HOSTS.includes(host) ? host : firebaseDomain;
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
