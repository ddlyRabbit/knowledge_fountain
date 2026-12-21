const assert = require("node:assert/strict");

module.exports = async function checkMRP(page, days) {
  const card = page.locator('.course[href*="multi-robot-planning"]');
  await card.waitFor();
  assert.equal(await card.evaluate(el=>el.classList.contains("t-py")),false);
  assert.equal(await page.locator(".course.t-py").filter({hasText:/C\+\+ refresh|Python for robotics/}).count(),2);
  assert.equal((await card.locator(".code").innerText()).split("\n").length,2);
  await card.click();
  await page.locator(".lesson").first().waitFor();
  assert.equal(await page.locator(".lesson").count(),days.length);
  assert.deepEqual(await page.locator("#showcase .wp-mod").evaluateAll(nodes=>nodes.map(n=>n.dataset.href)),["#/day/24","#/day/25"]);
  assert.ok(!(await page.locator(".lesson").first().textContent()).includes("./mrp jupyter"));
  for (const day of days) {
    const heading = day.build.match(/^<p>([^<>]+)<\/p>/)[1];
    assert.ok(heading.length<=60,heading);
    await page.evaluate(n=>location.hash="#/day/"+n,day.num);
    const row=page.locator(".sec-build .txt");
    await page.waitForFunction(t=>document.querySelector(".sec-build .txt")?.textContent===t,heading,{timeout:4000});
    assert.equal(await page.locator(".day-switch label").evaluate(el=>el.firstChild.textContent),"Day "+day.num+" of "+days.length+" ▾");
    await row.click();
    const body=page.locator(".p-body .build-brief");
    await body.waitFor({timeout:4000});
    assert.equal(await page.locator(".p-title").innerText(),heading);
    assert.equal(await body.locator("a").count(),(day.build.match(/href=/g)||[]).length);
    assert.equal(await body.locator("code").count(),(day.build.match(/<code>/g)||[]).length);
    if(day.num===1) {
      assert.equal(await body.locator(".command").count(),6);
      assert.match(await body.innerText(),/downloaded the published course container/);
    }
    assert.ok(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll(".p-body,.p-head,.build-brief")].every(el=>el.scrollWidth<=el.clientWidth+1)),heading);
    await page.getByRole('button',{name:'Close viewer',exact:true}).click();
  }
};
