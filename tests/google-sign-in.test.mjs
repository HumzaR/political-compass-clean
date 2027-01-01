import test from "node:test";
import assert from "node:assert/strict";
import {
  googleSignInErrorMessage,
  pickAuthDomain,
} from "../lib/googleSignIn.js";

const FIREBASE = "project.firebaseapp.com";
const LIVE = "political-compass-app-tlgp.vercel.app";

test("only the live site handles sign-in on its own domain", () => {
  assert.equal(pickAuthDomain(LIVE, FIREBASE), LIVE);
  assert.equal(pickAuthDomain("preview-123.vercel.app", FIREBASE), FIREBASE);
  assert.equal(pickAuthDomain("localhost:3000", FIREBASE), FIREBASE);
  assert.equal(pickAuthDomain(undefined, FIREBASE), FIREBASE);
});

test("sign-in errors are readable, and closing the popup is not an error", () => {
  assert.equal(googleSignInErrorMessage({ code: "auth/popup-closed-by-user" }), "");
  assert.match(
    googleSignInErrorMessage({ code: "auth/unauthorized-domain" }, "compass.example"),
    /compass\.example/
  );
  assert.equal(googleSignInErrorMessage({ message: "boom" }), "boom");
});
