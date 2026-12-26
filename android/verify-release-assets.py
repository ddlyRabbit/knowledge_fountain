"""Assert that the release contains runnable shell/reader assets, never course data."""
import re
import sys
import zipfile

assert len(sys.argv) == 2, "Expected one release APK"
with zipfile.ZipFile(sys.argv[1]) as apk:
    assets = {p for p in apk.namelist() if p.startswith("assets/public/")}
    for required in (
        "concept-layout.mjs", "c++/vendor/cytoscape-3.33.1.mjs", "concept-mind.mjs", "concept-graph.mjs", "concept-registry.mjs", "concept-mind.css",
        "index.html", "c++/index.html", "course-cache.mjs", "course-shell.mjs",
        "c++/app.js", "c++/tour.mjs", "c++/sign-in.mjs", "c++/tour.css", "c++/private-course-ui.mjs", "c++/private-course-store.mjs", "c++/private-course-pdf.mjs", "c++/notebooks/src/course-pdfs.js", "c++/membership-client.mjs", "c++/membership-key.mjs", "c++/membership-learn.mjs", "c++/notebooks/src/membership-client.js", "c++/notebooks/src/membership-key.js", "c++/study-mode.mjs", "c++/study-mode.css", "c++/drive-session.mjs", "c++/course-notebook-setup.mjs", "c++/notebooks/src/learn-folder.js", "c++/notebooks/src/learn-pages.js", "c++/notebooks/index.html", "c++/notebooks/src/app.js", "c++/notebooks/src/native-pencil-adapter.js", "c++/notebooks/src/page-cleanup.js", "c++/daily-quiz.mjs", "c++/quiz.mjs", "c++/notebook-copies.mjs", "c++/annotate.mjs", "c++/ink-layer.mjs", "c++/ink-codec.mjs", "c++/ink-codec-worker.mjs", "c++/ink-wire.mjs", "c++/handwriting-recognition.mjs", "c++/handwriting-cleanup.mjs", "c++/vendor/handwriting/caveat-outline.mjs", "c++/vendor/handwriting/OFL.txt", "c++/vendor/pdf-lib.mjs", "c++/vendor/pdfjs/pdf.min.mjs", "c++/page-cleanup.mjs", "c++/trocr.mjs", "c++/trocr-assets.mjs", "c++/trocr-worker.mjs", "c++/vendor/ocr/TROCR-NOTICE.txt", "c++/learn-release-policy.mjs", "c++/local-ocr.mjs", "c++/local-ocr-assets.mjs", "c++/local-ocr-worker.mjs", "c++/local-ocr-ctc.mjs", "c++/vendor/ocr/ort.wasm.bundle.min.mjs", "c++/vendor/ocr/ort-wasm-simd-threaded.mjs", "c++/vendor/ocr/latin-vocab.mjs", "c++/vendor/ocr/LICENSE.txt", "c++/vendor/ocr/ONNX-LICENSE.txt", "c++/vendor/ocr/NOTICE.txt",
        "c++/notebooks/src/continuous-pages.js", "c++/notebooks/src/paper.js", "c++/notebooks/src/native-device.js", "c++/notebooks/src/notebook-lock.js", "c++/notebooks/src/reliability-ui.js", "c++/notebooks/src/editable-archive.js", "c++/notebooks/src/stored-zip.js", "c++/notebooks/src/trash-model.js", "c++/notebooks/src/search-ui.js", "c++/notebooks/src/search-worker.js", "c++/notebooks/src/search-index.js", "c++/notebooks/src/search-content.js", "c++/notebooks/src/search-client.js", "c++/notebooks/src/pdf-byte-source.js", "c++/notebooks/src/pdf-export-core.js", "c++/notebooks/src/pdf-export-worker.js", "c++/notebooks/src/document-scan.js", "c++/notebooks/src/share-output.js", "c++/notebooks/src/preset-authority.js",
    ):
        assert "assets/public/" + required in assets, f"Missing shell asset: {required}"
    for p in apk.namelist():
        assert not re.search(r"/vendor/ocr/.*\.(?:onnx|wasm)$",p), f"OCR model or WASM weights packaged: {p}"
        assert not re.search(r"(?:^|/)(?:data\.js|courses\.mjs|course-catalog-build\.mjs|course-catalog[^/]*\.json)$|/(?:quiz-packs|quizzes|read/lessons|python-robotics|projects/waypoint)/", p), f"Course payload packaged: {p}"
    landing = apk.read("assets/public/index.html")
    course = apk.read("assets/public/c++/index.html")
    assert b'<a class="course' not in landing, "Course cards pre-rendered into the app"
    assert b'data.js' not in course, "Course script is loaded by the shell"
    shell = apk.read("assets/public/c++/app.js")
    css = apk.read("assets/public/c++/style.css")
    assert b'content:"C++"' not in css, "Hardcoded C++ course badge packaged"

    for text in (
        b"Modern C++ with Robotics Problems", b"From modern C++17/20",
        b"Waypoint robotics portfolio", b"12-hour window", b"Python for robotics",
        b"Probabilistic Robotics", b"Effective Modern C++",
    ):
        assert all(text not in blob for blob in (landing, course, shell)), f"Course copy packaged: {text!r}"

print("Release APK contains shell and PDF reader, no course plan, catalog, lesson pages, or test fixture.")
