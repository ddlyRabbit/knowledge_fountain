# Robotic Manipulation (MIT 6.4210), private course

A private Learn course built from Russ Tedrake's [Robotic Manipulation](https://manipulation.csail.mit.edu) notes and the [Fall 2023 lectures](https://www.youtube.com/playlist?list=PLkx8KyIQkMfWr191lqbN8WfV08j-ui8WX). The course material is MIT's and unchanged. Learn only organizes it.

- **Learn concepts:** one row per Fall 2023 lecture. Read opens the matching section of the live HTML notes. Watch plays the lecture.
- **Problems:** every exercise from each chapter's Exercises section, in MIT's order, attached to the last lecture that covers that chapter. Each opens a page in `exercises/` with MIT's full prompt: figures copied from the notes, equations converted to MathML, and MIT's hidden answer comments removed. Coding exercises link MIT's starter notebook, pinned to one commit of `RussTedrake/manipulation`.
- **Set up my notebooks** (on the web, because it needs Google sign-in): copies every linked starter notebook into the learner's Google Drive and saves which copy is which to their Learn account. **Open my notebook in Colab** then works on the web and in the Android app. See `notebook-copies.mjs` in the repository root.

The exercise pages are public on GitHub Pages so that the Android app, which loads them without signing in, can show them. The course plan is private.

## Rebuild

```sh
npm install --prefix /tmp/mj mathjax-full@3.2.2
node manipulation/tools/build-course.mjs --mathjax /tmp/mj/node_modules/mathjax-full --manifest /private/out/manifest.json
```

The manifest includes the course's concept map, [`concept-map.json`](concept-map.json) (see [CONCEPTS.md](../CONCEPTS.md)). The build fails if any lecture or exercise is unmapped. A new exercise in the live notes therefore needs a map entry first. Its key is `dmanip-lecture-NN-problems-<chapter>-<n>`. To check or review the map without the network, run `node scripts/concept-map.mjs review private-manipulation`.

This rewrites `exercises/` from the live notes. Review the diff before committing. The manifest is private course data, so keep it out of the repository.

## Publish

Private courses are stored in Learn's D1 database. They are not in this repository. For a new manifest of an existing course, update the row in place: `UPDATE private_courses SET manifest='<manifest JSON>' WHERE id='private-manipulation';`. Otherwise, apply the manifest with `private_courses`, then add each authorised learner to `private_course_enrollment`, as described in [PRIVATE_COURSE_PREPARATION.md](../worker/scripts/PRIVATE_COURSE_PREPARATION.md). This course has no PDFs, so there are no masters to upload and no documents to register.
