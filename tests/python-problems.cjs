const assert = require("node:assert/strict");

module.exports = async function checkLab(page,day) {
  if(day.num===1 || day.num===2) {
    const depth=page.locator('.sec-depth');
    const chapter=day.num===1?'10':'13';
    assert.match(await depth.innerText(),/no PDF upload is required/);
    assert.doesNotMatch(await depth.innerText(),/Add PDF in Books|PDF copy optional/);
    assert.equal(day.refs.length,0);
    assert.equal(await depth.locator('.depth-note a').getAttribute('href'),
      'https://allendowney.github.io/ThinkPython/chap'+chapter+'.html');
    assert.equal(await depth.locator('input[type=checkbox]').count(),0);
  }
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
