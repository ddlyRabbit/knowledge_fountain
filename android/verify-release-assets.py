"""Assert that the release contains runnable shell/reader assets, never course data."""
import re
import sys
import zipfile

assert len(sys.argv) == 2, "Expected one release APK"
with zipfile.ZipFile(sys.argv[1]) as apk:
    assets = {p for p in apk.namelist() if p.startswith("assets/public/")}
    for required in (
        "index.html", "c++/index.html", "course-cache.mjs", "course-shell.mjs",
        "c++/app.js", "c++/annotate.mjs", "c++/vendor/pdfjs/pdf.min.mjs",
    ):
        assert "assets/public/" + required in assets, f"Missing shell asset: {required}"
    for p in apk.namelist():
        assert not re.search(r"(?:^|/)(?:data\.js|courses\.mjs|course-catalog-build\.mjs|course-catalog[^/]*\.json)$|/read/lessons/", p), f"Course payload packaged: {p}"
    landing = apk.read("assets/public/index.html")
    course = apk.read("assets/public/c++/index.html")
    assert b'<a class="course' not in landing, "Course cards pre-rendered into the app"
    assert b'data.js' not in course, "Course script is loaded by the shell"
print("Release APK contains shell and PDF reader, no course plan, catalog, lesson pages, or test fixture.")
