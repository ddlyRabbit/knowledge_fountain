// The home page at learn.societyofmind.co: one card per course.

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function card(c) {
  const tag = c.status === "coming-soon" ? "div" : "a";
  const attrs = c.status === "coming-soon" ? ' aria-disabled="true"' : ` href="${esc(c.path)}" data-key="${esc(c.progressKey || "")}"`;
  const cta = c.status === "coming-soon" ? '<span class="go off">Coming soon</span>' : '<span class="go">Start the course</span><span class="prog"></span>';
  return `
  <${tag} class="course${c.status === "coming-soon" ? " is-soon" : ""}${c.theme ? " t-" + esc(c.theme) : ""}"${attrs}>
    <div class="art" aria-hidden="true">
      <span class="mark">${esc(c.mark)}</span>
      <pre class="code">${esc(c.code || "")}</pre>
    </div>
    <div class="body">
      <div class="eyebrow">${esc(c.eyebrow)}</div>
      <h2>${esc(c.title)}</h2>
      <p class="tag">${esc(c.tagline)}</p>
      <dl class="stats">${c.stats.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>
      ${c.topics.length ? `<ul class="topics">${c.topics.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
      <div class="cta">${cta}</div>
    </div>
  </${tag}>`;
}

export function homePage(catalog=[], { preview = false } = {}) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Learn · Society of Mind</title>
<meta name="description" content="Hands-on courses you work through day by day, with videos, builds and problems.">
<meta name="theme-color" content="#f6f5f1" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1218" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/c++/layers.svg">
<link rel="stylesheet" href="/c++/learn.css?v=36">
${catalog.length ? `<style>
.library header .home-nav{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;column-gap:16px}
.library .home-nav .brand{justify-self:start}
.library .home-nav .acct{justify-self:end}
.library .home-nav [role="status"]{justify-self:end;color:var(--mute);font-size:13px;text-align:right}
.library .home-nav .home-blog,.library .home-footer .home-privacy{display:inline-flex;align-items:center;min-height:44px;color:var(--accent);font-size:14px;font-weight:600;text-decoration:underline;text-underline-offset:.2em}
.library .home-nav .home-blog{justify-self:end;white-space:nowrap}
.library footer.home-footer{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:0 24px}
@media(max-width:520px){
  .library header .home-nav{grid-template-columns:minmax(0,1fr) auto;column-gap:8px;row-gap:0;padding-bottom:4px}
  .library .home-nav .home-blog{grid-column:1/-1;justify-self:start}
  .library .home-nav .brand{white-space:nowrap}
  .library .home-nav [role="status"]{max-width:112px}
}
</style>` : ''}
</head>
<body class="library">
<header><div class="wrap${catalog.length ? ' home-nav' : ''}"><a class="brand" href="/">Society of Mind <span>Learn</span></a><a class="acct" id="acct" href="https://api.societyofmind.co/login?return=https%3A%2F%2Flearn.societyofmind.co%2F"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg><span>Sign in</span></a>${catalog.length ? '<a class="home-blog" href="https://societyofmind.co/" target="_blank" rel="noopener noreferrer">Society of Mind | Blogs</a>' : ''}</div></header>
<main class="wrap">
  <section class="hero">
    <h1>Learn by doing, one day at a time.</h1>
    <p>Build robotics skills with daily readings, videos, coding projects, and practice problems.</p>
  </section>
  <section class="courses" aria-label="Courses">
    ${catalog.map(card).join("")}
  </section>
${catalog.length ? '' : '  <p class="blog-nudge">More from Society of Mind: <a href="https://societyofmind.co/" target="_blank" rel="noopener noreferrer">visit the blog</a>.</p>\n'}</main>
${catalog.length ? '<footer class="wrap home-footer"><span>Progress saves in this browser. Sign in with GitHub to sync across devices.</span><a class="home-privacy" href="/privacy/">Privacy</a></footer>' : '<footer class="wrap">Progress saves in this browser. Sign in with GitHub to sync across devices.</footer>'}
<script src="/c++/learn-web-session.js?v=2"></script>
<script>
(function () {
  var API = "https://api.societyofmind.co", AKEY = "cpp-refresh-account-v1";
  var b = document.getElementById("acct");
  function get() { try { return JSON.parse(localStorage.getItem(AKEY)) || {}; } catch (e) { return {}; } }
  function paint(a) {
    a = a || get();
    if (!(a.token || a.cookie === true) || !a.user) return;
    var u = a.user || {};
    b.textContent = "";
    if (u.avatar && u.avatar.indexOf("https://") === 0) { var i = document.createElement("img"); i.src = u.avatar; i.alt = ""; b.appendChild(i); }
    var s = document.createElement("span"); s.textContent = u.login || "Account"; b.appendChild(s);
    b.href = "/c++/#/settings"; b.title = "Signed in with GitHub. Open your progress and account."; b.classList.add("in");
  }
  function msg(t) { var m = document.createElement("div"); m.className = "acct-msg"; m.textContent = t; document.querySelector(".hero").appendChild(m); }
  var h = location.hash, m = h.match(/^#login=([A-Za-z0-9_-]+)$/), e = h.match(/^#login-error=([a-z]+)$/);
  if (m || e) history.replaceState(null, "", location.pathname + location.search);
  if (e) msg(e[1] === "cancelled" ? "Sign-in was cancelled." : "GitHub sign-in didn't finish. Try again.");
  var web = window.learnWebSession;
  function store(value) {
    try { localStorage.setItem(AKEY, JSON.stringify(value)); } catch (error) {}
    paint(value);
  }
  async function showPrivateCourses(owner) {
    try {
      const { privateCatalog } = await import("/c++/private-course-client.mjs");
      const courses = await privateCatalog({ id: String(owner) });
      if (!courses.length || String(get().user?.id) !== String(owner)) return;
      const section = document.createElement("section");
      section.className = "private-courses";
      section.setAttribute("aria-label", "Your private courses");
      const heading = document.createElement("h2");
      heading.textContent = "Your private courses";
      const list = document.createElement("ul");
      for (const course of courses) {
        const li = document.createElement("li"), link = document.createElement("a");
        link.textContent = course.title;
        link.href = "/c++/?course=" + encodeURIComponent(course.id);
        li.append(link);
        list.append(li);
      }
      section.append(heading, list);
      document.querySelector("main").append(section);
      window.addEventListener("storage", event => {
        if (event.key === AKEY && String(get().user?.id) !== String(owner)) section.remove();
      });
    } catch (_) { /* Private discovery never blocks the public catalog. */ }
  }
  function legacyStart() {
    if (m) {
      fetch(API + "/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: m[1] }) })
        .then(function (r) { return r.json().then(function (x) { if (!r.ok) throw new Error(x.error || "sign-in failed"); return x; }); })
        .then(function (x) { store({ token: x.token, user: x.user, dirty: true, first: true, synced: 0 }); })
        .catch(function (err) { msg("Sign-in didn't finish: " + err.message); });
    }
    paint();
  }
  if (web && web.canonical()) {
    const prior = get();
    web.probe().then(async function (result) {
      if (result.enabled === false) {
        if (!web.hasCookie(prior)) legacyStart();
        return;
      }
      if (m) result = await web.signIn(m[1]);
      else if (!result.user && prior.token) {
        try { result = await web.signIn(null, prior.token); }
        catch (error) { if (error.status !== 401) throw error; }
      }
      const current = web.account(result, prior);
      if (current.user && m) { current.first = true; current.dirty = true; }
      store(current);
      if (result.enabled && current.user && current.cookie) void showPrivateCourses(current.user.id);
    }).catch(function(error) { if (m) msg("Sign-in didn't finish: " + error.message); });
  } else if (window.tabletOffline || location.origin !== "https://learn.societyofmind.co") {
    legacyStart();
  } else if (m) {
    msg("Sign-in didn't finish: reload the course and try again.");
  }

})();
document.querySelectorAll(".course[data-key]").forEach(function (a) {
  try {
    var account=JSON.parse(localStorage.getItem("cpp-refresh-account-v1")||"{}")||{};
    var owner=(account.cookie===true||account.token)&&/^[0-9]{1,20}$/.test(String(account.user?.id))?String(account.user.id):"guest";
    var key=a.getAttribute("data-key");
    var s=JSON.parse(localStorage.getItem(key+":"+owner)||"{}");
    var n = Object.values(s.checks || {}).filter(Boolean).length;
    if (n) { a.querySelector(".go").textContent = "Continue"; a.querySelector(".prog").textContent = "View course progress"; }
  } catch (e) {}
});
</script>
</body>
</html>`;
  if (!preview) return html;
  return html.replace(/<a class="acct" id="acct"[\s\S]*?<\/a>/, '<span role="status">PR preview · Guest only</span>')
    .replace(/<script src="\/c\+\+\/learn-web-session[\s\S]*?<\/script>[\s\S]*?<\/script>/, "")
    .replace("Progress saves in this browser. Sign in with GitHub to sync across devices.",
      "Progress stays in this browser. Sign-in and sync are off in this preview.");

}
