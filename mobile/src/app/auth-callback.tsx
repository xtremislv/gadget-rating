import { Redirect } from "expo-router";

// The Google sign-in deep link (gadgetrating://auth-callback?code=…) lands here.
// The code is exchanged in session.tsx; this screen just goes home.
export default function AuthCallback() {
  return <Redirect href="/" />;
}
