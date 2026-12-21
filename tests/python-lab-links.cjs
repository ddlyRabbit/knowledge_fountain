const assert = require("node:assert/strict");

module.exports = async function checkPythonLabs(mind, android) {
  const search = mind.getByLabel("Find a concept");
  for (const [i, term] of ["Data aggregation", "NumPy", "Gymnasium", "PyTorch", "TensorBoard"].entries()) {
    const day = i + 1;
    await search.fill(term);
    await search.press("Enter");
    const item = "dpy-telemetry-day-" + day + "-problems-colab-lab-" + day;
    const source = mind.locator('.cm-source[href*="item=' + item + '&"]');
    await source.waitFor({ timeout: 5000 });
    const href = new URL(await source.getAttribute("href"), "https://learn.societyofmind.co");
    assert.equal(href.hash, "#/day/" + day);
    assert.equal(href.pathname, android ? "/c++/index.html" : "/python-robotics/");
    if (android) assert.equal(href.searchParams.get("course"), "python-robotics");
  }
};
