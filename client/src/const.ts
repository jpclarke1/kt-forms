export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

// OAuth removed - using standalone authentication only
// Generate login URL at runtime so redirect URI reflects the current origin.
// Optional returnUrl parameter allows redirecting back to a specific page after OAuth completes
// export const getLoginUrl = (returnUrl?: string) => {
//   const oauthPortalUrl = import.meta.env.VITE_OAUTH_PORTAL_URL;
//   const appId = import.meta.env.VITE_APP_ID;
//   const redirectUri = `${window.location.origin}/api/oauth/callback`;
//
//   // Encode both the redirect URI and the return URL in the state parameter
//   // Format: base64(JSON({ redirectUri, returnUrl }))
//   const stateData = {
//     redirectUri,
//     returnUrl: returnUrl || "/"
//   };
//   const state = btoa(JSON.stringify(stateData));
//
//   const url = new URL(`${oauthPortalUrl}/app-auth`);
//   url.searchParams.set("appId", appId);
//   url.searchParams.set("redirectUri", redirectUri);
//   url.searchParams.set("state", state);
//   url.searchParams.set("type", "signIn");
//
//   return url.toString();
// };
