const assert = require("node:assert/strict");

module.exports = async function checkLab(page,day) {
  const guide = day.concepts.find(c=>c.readTitle==="Hands-on lab");
  const problem = page.locator(".sec-problems li[data-k]").filter({hasText:guide.title});
  const read = problem.getByRole("button",{name:"Read "+guide.title+" · "+guide.readTitle,exact:true});
  await read.waitFor();
  assert.equal(await page.locator(".sec-build").count(),0);
  assert.equal(await page.locator(".sec-topics li[data-k]").count(),day.concepts.length-1);
  assert.equal(await page.locator(".sec-topics").getByText(guide.title).count(),0);
  assert.equal(await problem.locator("input").count(),1);
  assert.equal(await page.locator(".sec-problems input").count(),day.problems.length);
  const href = await problem.locator('a[href*="colab.research.google.com/github/"]').getAttribute("href");
  assert.ok(day.problems.some(row=>row.includes(href)));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await read.click();
  await page.waitForFunction(t=>document.querySelector('.p-body iframe')?.srcdoc?.includes(t),guide.title,{timeout:6000});
  assert.match(await page.locator(".p-crumb").textContent(),/Problems/);
  assert.ok((await page.locator(".p-body iframe").getAttribute("srcdoc")).includes("10. "));
  await page.locator('.p-tools [aria-label="Close viewer"]').click();
};
