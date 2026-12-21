/* Finds where each referenced item, chapter or section starts in an uploaded book PDF.
   Runs only in the browser; the PDF never leaves it. Works on a pdf.js document. */
(function (root) {
  "use strict";

  function norm(s) { return String(s || "").replace(/\s+/g, " ").trim(); }

  // Patterns for a heading that starts a reference, as it appears in a bookmark title.
  function titleMatch(kind, x, title) {
    var t = norm(title);
    if (kind === "item") return new RegExp("^item\\s*" + x + "\\b", "i").test(t);
    if (kind === "chapter") return new RegExp("^(?:chapter\\s+)?" + x + "(?![.\\d])(?:[.:)\\s-]|$)", "i").test(t);
    var esc = x.replace(".", "\\.");
    return new RegExp("^(?:section\\s+)?" + esc + "(?![.\\d])(?:[.:)\\s-]|$)", "i").test(t);
  }

  // Walk the bookmark tree: [{title, depth, dest}]
  async function flatOutline(pdf) {
    var out = [];
    var outline = await pdf.getOutline();
    function walk(items, depth) {
      (items || []).forEach(function (it) {
        out.push({ title: it.title, depth: depth, dest: it.dest });
        walk(it.items, depth + 1);
      });
    }
    walk(outline, 0);
    return out;
  }

  async function destPage(pdf, dest) {
    try {
      var d = typeof dest === "string" ? await pdf.getDestination(dest) : dest;
      if (!d || d[0] == null) return null;
      if (typeof d[0] === "number") return d[0] + 1;
      return (await pdf.getPageIndex(d[0])) + 1;
    } catch (e) { return null; }
  }

  // Text of each page, split into lines by position.
  async function pageLines(pdf, p) {
    var page = await pdf.getPage(p);
    var tc = await page.getTextContent();
    var lines = [], cur = "", lastY = null;
    tc.items.forEach(function (it) {
      var y = it.transform ? Math.round(it.transform[5]) : 0;
      if (lastY !== null && Math.abs(y - lastY) > 2) { lines.push(norm(cur)); cur = ""; }
      cur += it.str + (it.hasEOL ? " " : "");
      lastY = y;
    });
    if (cur) lines.push(norm(cur));
    return lines.filter(Boolean);
  }

  function lineMatch(kind, x, line) {
    if (kind === "item") return new RegExp("^item\\s+" + x + "\\s*[:.]", "i").test(line);
    if (kind === "chapter") return new RegExp("^chapter\\s+" + x + "\\b(?!\\.\\d)", "i").test(line);
    return new RegExp("^" + x.replace(".", "\\.") + "(?![.\\d])\\s+\\S", "").test(line);
  }
  // A contents or index page lists many headings; skip those when searching text.
  function looksLikeList(kind, lines) {
    if (lines.slice(0, 6).some(function (l) { return /^(?:table of )?contents$|^(?:brief )?contents$|^index$/i.test(l); })) return true;
    var re = kind === "item" ? /^item\s+\d+\s*[:.]/i : (kind === "chapter" ? /^chapter\s+\d+/i : /^\d+\.\d+(?![.\d])\s+\S/);
    var n = 0;
    lines.forEach(function (l) { if (re.test(l)) n++; });
    if (/\.{4,}|\s\d+\s*$/.test(lines.join("\n")) && n >= 3) return true;
    var toc = 0;
    lines.forEach(function (l) { if (/^(?:chapter\s+|item\s+)?\d+(?:\.\d+)*[:.]?\s+\S.*?(?:\.{2,}|\s)\s*[\divxlc]+$/i.test(l)) toc++; });
    if (toc >= 4) return true;
    return n >= (kind === "section" ? 6 : 4);
  }

  // Does a piece of text carry the expected heading? Most of its longer words must appear.
  function words(s) {
    return norm(s).toLowerCase().replace(/std::/g, "").replace(/[^a-z0-9+]+/g, " ").split(" ")
      .filter(function (w) { return w.length > 2; });
  }
  function titleOk(expected, text) {
    if (!expected) return true;
    var want = words(expected), have = " " + words(text).join(" ") + " ";
    if (!want.length) return true;
    var n = 0;
    want.forEach(function (w) { if (have.indexOf(" " + w + " ") >= 0) n++; });
    return n / want.length >= 0.7;
  }
  // A line near the top of a page that starts this item, chapter or section by number.
  function numberLine(kind, x, line) {
    if (/\.{3,}|(?:\.\s){3,}/.test(line)) return false;
    if (lineMatch(kind, x, line)) return true;
    var esc = x.replace(".", "\\.");
    if (kind === "chapter") return new RegExp("^(?:chapter\\s+)?" + esc + "(?![.\\d])(?:\\s+\\S.*)?$", "i").test(line);
    if (kind === "item") return new RegExp("^item\\s*" + esc + "\\b", "i").test(line);
    return false;
  }

  // refs: [{k, x, t}] for this book. Returns {key: {p, how, title, ok, label}} with key "k:x".
  // ok is true when the page's heading matches the expected title.
  async function locate(pdf, refs, onProgress, sections) {
    var found = {}, want = {};
    refs.forEach(function (r) { want[r.k + ":" + r.x] = r; });

    // 1. Bookmarks, the most reliable source. Number and title must agree; if a copy
    //    numbers things differently, a bookmark with the right title wins.
    var flat = [];
    try { flat = await flatOutline(pdf); } catch (e) { flat = []; }
    for (var key in want) {
      var r = want[key], byNum = null, byTitle = null;
      for (var i = 0; i < flat.length; i++) {
        var f = flat[i], numOk = titleMatch(r.k, r.x, f.title), tOk = r.t && titleOk(r.t, f.title);
        if (numOk && (tOk || !r.t) && (!byNum || !byNum.ok || f.depth < byNum.f.depth)) byNum = { f: f, ok: true };
        else if (numOk && !byNum) byNum = { f: f, ok: false };
        if (tOk && !byTitle) byTitle = f;
      }
      var pick = byNum && byNum.ok ? byNum : (byTitle ? { f: byTitle, ok: true, renum: !!byNum } : byNum);
      if (pick) {
        var p = await destPage(pdf, pick.f.dest);
        if (p && sections && pick.ok) {
          var headings = [];
          for (var j = flat.indexOf(pick.f)+1; j < flat.length && flat[j].depth > pick.f.depth && headings.length < 120; j++) {
            headings.push(norm(flat[j].title).slice(0,150));
          }
          sections[key] = headings;
        }
        if (p) found[key] = { p: p, how: "bookmark", title: norm(pick.f.title).slice(0, 90), ok: pick.ok };
      }
    }

    // 2. Read the text for anything the bookmarks missed, or found without a title match.
    var todo = Object.keys(want).filter(function (k) { return !found[k] || !found[k].ok; });
    var best = {}, byT = {};
    for (var pg = 1; pg <= pdf.numPages && todo.length; pg++) {
      if (onProgress && pg % 10 === 0) onProgress(pg, pdf.numPages);
      var lines;
      try { lines = await pageLines(pdf, pg); } catch (e) { continue; }
      if (!lines.length) continue;
      var top = lines.slice(0, 14);
      todo = todo.filter(function (k) {
        var r = want[k];
        if (looksLikeList(r.k, lines)) return true;
        var at = -1;
        for (var j = 0; j < top.length; j++) if (numberLine(r.k, r.x, top[j])) { at = j; break; }
        if (at < 0) {
          if (r.t && !byT[k]) {
            for (var q = 0; q < top.length; q++) {
              if (!/\.{3,}/.test(top[q]) && titleOk(r.t, top[q]) && words(top[q]).length <= words(r.t).length + 3) {
                byT[k] = { p: pg, how: "text", title: top[q].slice(0, 90), ok: true }; break;
              }
            }
          }
          return true;
        }
        var near = top.slice(at, at + 4).join(" ");
        var ok = titleOk(r.t, near);
        if (ok) { best[k] = { p: pg, how: "text", title: near.slice(0, 90), ok: true }; return false; }
        if (!best[k]) best[k] = { p: pg, how: "text", title: top[at].slice(0, 90), ok: false };
        return true;
      });
    }
    Object.keys(byT).forEach(function (k) { if (!best[k] || !best[k].ok) best[k] = byT[k]; });
    Object.keys(best).forEach(function (k) {
      if (!found[k] || (best[k].ok && !found[k].ok)) found[k] = best[k];
    });

    // Printed page numbers, when the PDF has them.
    var labels = null;
    try { labels = await pdf.getPageLabels(); } catch (e) { labels = null; }
    Object.keys(found).forEach(function (k) {
      var lb = labels && labels[found[k].p - 1];
      if (lb && lb !== String(found[k].p)) found[k].label = lb;
    });
    return found;
  }

  root.BookIndex = { locate: locate, titleMatch: titleMatch, lineMatch: lineMatch, titleOk: titleOk };
})(typeof window !== "undefined" ? window : globalThis);
