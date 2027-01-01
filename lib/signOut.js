import { signOut } from "firebase/auth";
import { auth } from "./firebase";
import { forgetSyncedAnswers } from "./answers";

export async function signOutUser() {
  // Needs the session, so it runs first; it must never block signing out.
  await Promise.race([
    forgetSyncedAnswers().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  await signOut(auth);
}
