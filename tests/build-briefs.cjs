const assert = require("node:assert/strict");

// Exercise the course that was opened from the library, including its real
// progress namespace, viewer and the static pages served by this checkout.
module.exports = async function checkBuildBriefs(page, base, owner) {
  const width = page.viewportSize().width;
  const key = "cpp-refresh-progress-v1:" + owner;
  const card = page.locator(".sec-build");
  const checkbox = card.getByRole("checkbox");
  const pane = page.locator(".pane");
  const frame = page.frameLocator(".p-body iframe");
  await page.getByRole("link", {name: "Open Day 1", exact: true}).click();
  for (let day = 1; day <= 21; day++) {
    const url = base + String(day).padStart(2, "0") + ".html";
    if (day > 1) await page.getByLabel("Jump to day").selectOption("#/day/" + day);
    const statement = card.locator('.txt > a[href="' + url + '"]');
    await statement.waitFor({timeout: 5000});
    const text = await statement.innerText();
    assert.ok(text.length > 30 && text.length <= 90, text);
    assert.equal(await card.locator(".txt").innerText(), text);
    assert.equal(await checkbox.count(), 1);
    assert.equal(await checkbox.isChecked(), false);
    await statement.click();
    await frame.getByRole("heading", {name: "Check by hand"}).waitFor({timeout: 5000});
    assert.ok(await pane.locator(".p-title").evaluate(el => el.scrollHeight <= el.clientHeight + 1),
      "Statement fits the viewer header on day " + day + " at " + width);
    assert.equal(await pane.locator("iframe").getAttribute("src"), url);
    assert.equal(await pane.locator(".concept-routes, [data-source-kind]").count(), 0);
    assert.equal(await checkbox.isChecked(), false);
    assert.ok(await pane.evaluate(el => {
      const r = el.getBoundingClientRect();
      const left = document.querySelector(".checklist").getBoundingClientRect();
      return document.documentElement.scrollWidth <= innerWidth && (innerWidth > 900
        ? left.width > 0 && left.right <= r.left && r.right <= innerWidth
        : r.top === 0 && r.width === innerWidth && r.height === innerHeight);
    }), "Viewer geometry on day " + day + " at " + width);
    assert.ok(await frame.locator("main").evaluate((main, n) =>
      main.querySelector("header p").textContent.startsWith("Day " + n + " ·") &&
      main.querySelectorAll("dt code").length > 0 && main.querySelectorAll("ol li").length >= 3 &&
      document.documentElement.scrollWidth <= innerWidth &&
      getComputedStyle(main.querySelector("dl")).borderLeftWidth === "3px", day),
      "Brief content and wrapping on day " + day + " at " + width);
    if (day === 21) {
      assert.match(await frame.locator("main").innerText(), /waypoint\.svg/);
      await pane.getByRole("button", {name: "Tick", exact: true}).click();
      assert.equal(await checkbox.isChecked(), true);
      assert.equal(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).checks["dv2-21-build-0"], key), 1);
      await page.reload();
      await checkbox.waitFor();
      assert.equal(await checkbox.isChecked(), true);
      await checkbox.uncheck();
      assert.equal(await pane.isVisible(), false);
      await card.locator(".open").click();
      await frame.locator("h1").waitFor();
    }
    await pane.getByRole("button", {name: "Close viewer"}).click();
  }
  console.log("PASS: 21 Build cards, briefs and progress at", width, base);
};
