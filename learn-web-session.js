(function () {
  "use strict";
  const origin = "https://learn.societyofmind.co";
  const endpoint = "https://api.societyofmind.co/web-session";
  const canonical = () => location.origin === origin && !window.tabletOffline;
  async function request(init) {
    const response = await fetch(endpoint, { credentials: "include", cache: "no-store", ...init });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.error || "Browser sign-in is temporarily unavailable.");
      error.status = response.status;
      throw error;
    }
    return result;
  }
  function probe(init) { return request({ signal: init?.signal }); }
  function signIn(code, oldBearer) {
    const headers = { "Content-Type": "application/json" };
    if (oldBearer) headers.Authorization = "Bearer " + oldBearer;
    return request({ method: "POST", headers, body: JSON.stringify(code ? { code } : {}) });
  }
  async function signOut(id) {
    const result = await request({ method: "DELETE", headers: { "X-Learn-Account": String(id) } });
    // The server has revoked the cookie. Native iOS can now cancel pending
    // auth and clear only its local SDK/cache, not the shared Google grant.
    if (window.__somIOSNative === true && typeof window.__somIOSNativeLogout === "function") {
      // Never delay a successful server logout if WebKit loses its handler.
      let timer;
      try { await Promise.race([Promise.resolve().then(() => window.__somIOSNativeLogout()), new Promise(resolve => { timer=setTimeout(resolve, 2000); })]); }
      catch {} finally { clearTimeout(timer); }
    }
    return result;
  }
  const hasCookie = (a) => a?.cookie === true;
  function account(result, previous) {
    if (!result.user) return {};
    const old = previous && String(previous.user?.id) === String(result.user.id) ? previous : {};
    const { token, ...metadata } = old;
    return { ...metadata, user: result.user, cookie: true };
  }
  async function adoptDriveGrant(result) {
    const user=result?.user;
    if(!user?.googleSub||!user?.id)return;
    let grant=result.driveGrant;
    if(!grant&&window.__somIOSNative===true)try{grant=await window.__somIOSGoogleAuth?.takeSignupGrant?.({owner:String(user.id),googleSub:user.googleSub});}catch{}
    if(!grant||grant.googleSub!==user.googleSub)return;
    try { const m=await import("/c++/drive-session.mjs");await m.seedGoogleDriveGrant({owner:String(user.id),...grant}); }
    catch { /* Identity login succeeded; Drive can be connected later. */ }
  }
  window.learnWebSession = { canonical, probe, signIn, signOut, hasCookie, account, adoptDriveGrant };
})();
