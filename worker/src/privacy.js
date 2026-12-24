// Common website legal links. The Android bundle still uses its unchanged
// offline launcher, so these are added only by the web page renderers.
export const legalFooterCSS = `<style>
.som-legal{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0 20px;color:var(--mute);font-size:14px}
.som-legal-links{display:flex;align-items:center;flex-wrap:wrap;gap:0 16px}
.som-legal-links a{display:inline-flex;align-items:center;min-height:44px;color:var(--accent);font-size:14px;font-weight:600;text-decoration:underline;text-underline-offset:.2em}
</style>`;
export function legalFooterLinks() {
  return `<div class="som-legal"><span>© ${new Date().getUTCFullYear()} Society of Mind</span><nav class="som-legal-links" aria-label="Legal"><a href="/privacy/">Privacy</a><a href="/privacy/#copyright">Copyright</a><a href="/support/">Support</a><a href="/account/delete/">Delete account</a></nav></div>`;
}

// Public, unauthenticated notice for the Learn website and Android app.
export function privacyPage({provider="github",authProvider=provider}={}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="canonical" href="https://learn.societyofmind.co/privacy/">
<meta name="description" content="How Society of Mind Learn handles sign-in, course progress, private PDFs, annotations and account data.">
<title>Learn privacy notice · Society of Mind</title>
<link rel="icon" href="/c++/layers.svg?v=2">
<link rel="stylesheet" href="/c++/learn.css?v=41">
<style>
  .library .privacy-notice{box-sizing:border-box;width:min(91%,46rem);margin:clamp(24px,6vw,64px) auto;padding:clamp(20px,5vw,48px);background:var(--card);border:1px solid var(--line);border-radius:var(--radius);line-height:1.65}
  .library .privacy-notice h2{font-size:1.22rem;margin:1.6em 0 .35em}
  .library .privacy-notice p{color:var(--ink2);margin:.45em 0}
  .library .privacy-notice a{color:var(--accent);text-decoration:underline;text-underline-offset:.18em}
</style>
${legalFooterCSS}
</head>
<body class="library">
<header><div class="wrap"><a class="brand" href="/">Society of Mind <span>Learn</span></a></div></header>
<main class="privacy-notice">
  <h1>Learn privacy notice</h1>
  <p>This notice covers Society of Mind Learn on the web, Android, iPhone and iPad.</p>
  <h2>Shared account and membership</h2>
  <p>Learn and SoM Notebooks can use the same Society of Mind account. Sign-in with Apple provides a provider-specific identifier; we do not request your Apple email address or real name. If you explicitly link Google and Apple sign-in, both credentials identify your same account. We do not merge accounts by matching email. The separate Drive consent is optional, and your Drive access token is not your Society of Mind membership identity.</p>
  <p>When you purchase a membership, the stores process payment. Our service uses a pseudonymous account identifier, purchase identifiers and subscription state for validation, restoration, fraud prevention and legally required financial records. It does not receive card details.</p>
  <h2>Delete your account</h2><p>Request permanent deletion in account settings or <a href="/account/delete/">on the web</a>. This removes hosted account data, progress, quizzes, annotations and private Learn PDF copies. Files that belong to you in Drive, OneDrive or iCloud are not deleted. Cancel store subscriptions separately. Required purchase/security records and temporarily retained storage versions may remain as described in the deletion flow. <a href="/support/">Support</a> can help with a deletion receipt.</p>
  <h2>What stays on your device</h2>
  <p>The installed web app saves public app files and the public course catalog. Downloaded articles, local PDFs, reading positions and unsaved pen strokes can remain in this browser after sign-out. Private courses require an online access check. On a shared computer use a separate browser profile. Export or sync your work before clearing site data, which removes offline copies and local drafts.</p>
  <p>You can study without signing in. Your progress, quiz drafts and results, notes, study dates, and PDFs you add can be saved in your browser or installed app. Other learners cannot see them. Clearing your browser’s site data or uninstalling the app can remove local copies that haven’t synced or been exported.</p>
  ${authProvider==="google"?`<h2>What Google sign-in shares</h2>
  <p>Learn receives Google's stable account identifier, your display name and profile picture. It stores those profile fields, first and most recent sign-in times, and session records, to recognize your account and sync your study data. Learn never asks for your Google password.</p>
  <p>When signing in, Google also offers limited <code>drive.file</code> access for personal notebook copies. You can decline Drive access and still use your Learn account. If you connect later, use the same Google account. Learn never keeps your Google Drive access token in browser storage. A short-lived, encrypted one-use handoff can carry your access token during sign-in; it expires in two minutes. Learn does not keep a Drive refresh token.</p>
  <p>Your first sign-in may generate an operational email to the site owner containing your account display name and registration time. It does not include your email address, numeric account ID, avatar, or study data.</p>
  <p>Any records created under the earlier GitHub sign-in are retained separately; no old account is automatically linked or transferred to a Google account.</p>`:`  <h2>What GitHub sign-in shares</h2>
  <p>Learn receives your GitHub account ID, username, and avatar URL. It stores these profile fields, first and most recent sign-in times, and session records so it can recognize your account and sync your study data. Learn doesn’t ask for your GitHub password or store your email address as an account field.</p>
  <p>Your first sign-in may generate an operational email to the site owner containing your GitHub username and registration time. It does not include your email address, numeric account ID, avatar, or study data.</p>`}
  <h2>What syncs</h2>
  <p>If you sign in and sync, Learn can store your checkmarks, notes, study dates, and book details such as filenames and chapter locations. Learn stores submitted quiz answers, scores, timing, and the quiz revision with your account for self-assessment and cross-device review. Other learners cannot see your quiz results. Cloudflare hosts Learn’s API and database. PDFs you upload for sync are stored in a private Backblaze B2 bucket. Learn stores your handwriting separately on your device and, when you sync, in Cloudflare’s database. This includes stroke shapes, timing, pressure and pen angles when available. Export PDF creates a copy with your marks. Other learners cannot access your uploaded books. Only upload PDFs you have permission to store.</p>
  <h2>Handwriting cleanup</h2>
  <p>Clean handwriting can recognize eligible pen marks on the current PDF page locally on your device. Supported browsers and Android WebViews use a local Latin handwriting model for automatic English cleanup; iOS can use the platform's on-device recognition. Optional Android ML Kit Digital Ink recognition may use its downloaded native model separately. Optional model files are downloaded only after you approve the download. The browser fetches only public model files, without account credentials, and recognition uses isolated ink rather than the PDF or private account information. Neither your handwriting nor recognized text is sent to the model provider for recognition. Google’s SDK may contact Google for model updates and collect performance and usage diagnostics, as described in <a href="https://developers.google.com/ml-kit/terms">ML Kit’s privacy terms</a>. Confident prose is replaced in place as ordinary PDF annotation ink, following your existing annotation sync settings. Uncertain regions are left unchanged; Undo in the current reader session restores the original marks.</p>
  <h2>Managing your copies</h2>
  <p>Use Books to remove a book and check whether its synced copy has been removed. Older storage versions may remain under the storage provider’s lifecycle settings. Progress offers export and reset controls. Signing out ends your session but does not delete saved progress or PDFs. A file you downloaded is managed separately on your device.</p>
  <h2>Google Drive notebooks and optional study mode</h2>
  <p>Study mode connects to a private workspace in your own Google Drive using Google's limited <code>drive.file</code> scope. The same connection can be used for notebook copies and study notebooks. If you already have a private workspace, select that account and workspace; Learn will never silently create a replacement for a missing known workspace.</p>
  <p>Course notebooks use stable course, day and topic identifiers. Handwriting, typed notes, images, audio recordings and explicitly saved course links stay on your device for offline use and sync to your connected Drive, not to Learn's database. Links can include a PDF page or a video timestamp you enter, without a private file address or access credential. Voice recording on Learn web and supported iOS starts only when you explicitly press Record and approve microphone access. Learn Android can play existing notebook voice notes but does not request microphone recording access. Disconnecting stops further Drive synchronization and retains your local work. Your Google account controls the source files, storage and access.</p>
  <p>Some courses offer Set up my notebooks. It uses the limited permission requested at sign-in, or asks for that permission if you have not approved Drive access. Learn copies the course’s starter notebooks into a folder in your Drive and opens those copies in Google Colab. With this permission Learn can reach files that it creates or that you explicitly open or share with the application; it cannot see the rest of your Drive.</p>
  <p>Learn labels each copy in your Drive with its course and notebook, so setup on another device finds your existing copies instead of making new ones. If you are signed in, Learn also saves the Drive file IDs of your copies with your account, so the website and Android app can open them on any device. Learn does not keep your notebook code or its outputs, or persist a Google access token for later use. Learn’s use of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements. You can revoke access at any time in your Google Account’s third-party connections. Your notebook copies stay in your Drive until you delete them.</p>
  <h2>Optional Society of Mind membership</h2>
  <p>If membership is enabled, Apple or Google processes in-app purchases and determines the localized price, renewal, and refund. Society of Mind does not receive your card details. Learn stores a random shared account identifier, encrypted store purchase references, product and store identifiers, verification and renewal status, dates, and notification identifiers to verify access across Learn and SoM Notebooks, prevent duplicate charges and repeated trials, restore purchases, and reconcile refunds. The app can retain a signed short-lived offline access confirmation. Your private notebook files remain in your chosen storage. Membership is not required to read or export existing work, and does not gate third-party course materials. Purchase records required for verification and fraud prevention may be retained pseudonymously after account deletion. See <a href="/membership-terms/">membership terms</a>.</p>
  <h2>External resources</h2>
  <p>Course links and embedded videos can take you to or load content from other providers. Those providers handle your interaction according to their own privacy policies.</p>
  <p>Private courses you import from your own AI-generated ZIP use your connected Google Drive instead of Learn’s course storage. Learn validates and extracts the selected archive on your device. Its course manifest, PDF originals, annotation records, progress changes and submitted quiz attempts sync privately to your Drive. Learn does not receive those records. The private course URL contains an opaque identifier. Your original ZIP is not changed; an interrupted import may leave verified, reusable PDF assets in your own workspace, but does not publish an incomplete course. Cached material stays on your device; sign out or disconnect to hide it from other accounts. Removing a private course hides its manifest from the catalog, not its original PDFs or private annotations.</p>
  <h2 id="copyright">Copyright &amp; course materials</h2>
  <p>Copyright in Society of Mind Learn’s original materials and site design is subject to the licenses expressly provided with that work. Third-party readings, videos, books, notebooks, code and other materials retain their respective authors’ and publishers’ rights and license terms. Course credits and source links acknowledge their origins. Inclusion or linking does not grant additional rights to copy, publish or redistribute third-party material.</p>
  <p><a href="/">Back to Learn</a> · <a href="https://societyofmind.co/privacy/">Blog privacy notice</a></p>
</main>
<footer class="wrap">${legalFooterLinks()}</footer>
</body>
</html>`;
}
