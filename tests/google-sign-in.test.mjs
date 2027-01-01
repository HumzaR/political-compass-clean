import test from "node:test";
import assert from "node:assert/strict";
import {
  googleSignInErrorMessage,
  pickAuthDomain,
} from "../lib/googleSignIn.js";

const FIREBASE = "project.firebaseapp.com";
const location = { protocol: "https:", host: "compass.example" };

test("auth domain is the app's own only when popups are unavailable over https", () => {
  assert.equal(pickAuthDomain(undefined, FIREBASE), FIREBASE);
  assert.equal(pickAuthDomain({ open() {}, location }, FIREBASE), FIREBASE);
  assert.equal(pickAuthDomain({ location }, FIREBASE), "compass.example");
  assert.equal(
    pickAuthDomain({ location: { protocol: "http:", host: "localhost:3000" } }, FIREBASE),
    FIREBASE
  );
});

test("sign-in errors are readable, and closing the popup is not an error", () => {
  assert.equal(googleSignInErrorMessage({ code: "auth/popup-closed-by-user" }), "");
  assert.match(
    googleSignInErrorMessage({ code: "auth/unauthorized-domain" }, "compass.example"),
    /compass\.example/
  );
  assert.equal(googleSignInErrorMessage({ message: "boom" }), "boom");
});
