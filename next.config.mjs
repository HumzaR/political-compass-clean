// Keep the fallback in step with src/lib/firebase.ts.
const firebaseDomain =
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "political-compass-2bd97.firebaseapp.com";

/** @type {import('next').NextConfig} */
export default {
  // Serve Firebase's sign-in handler from our own domain; see lib/googleSignIn.js.
  async rewrites() {
    return [
      {
        source: "/__/auth/:path*",
        destination: `https://${firebaseDomain}/__/auth/:path*`,
      },
      {
        source: "/__/firebase/init.json",
        destination: `https://${firebaseDomain}/__/firebase/init.json`,
      },
    ];
  },
};
