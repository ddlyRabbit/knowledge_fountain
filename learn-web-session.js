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
  function signOut(id) { return request({ method: "DELETE", headers: { "X-Learn-Account": String(id) } }); }
  const hasCookie = (a) => a?.cookie === true;
  function account(result, previous) {
    if (!result.user) return {};
    const old = previous && String(previous.user?.id) === String(result.user.id) ? previous : {};
    const { token, ...metadata } = old;
    return { ...metadata, user: result.user, cookie: true };
  }
  window.learnWebSession = { canonical, probe, signIn, signOut, hasCookie, account };
})();
