// Run with playwright-cli run-code --filename=scripts/check-ui-form.js after bundling the fixture.
async (page) => {
  const test = await page.context().newPage();
  try {
    await test.addScriptTag({ path: "checks/ui-primitives.fixture.js" });
    const button = (name) => test.getByRole("button", { name, exact: true });
    const toggle = (name) => test.getByRole("switch", { name, exact: true });
    const output = test.locator("output");
    let expected = "";
    async function expectEvents(event = "") {
      expected += event;
      const actual = await output.textContent();
      if (actual !== expected) throw Error("Expected " + expected + ", received " + actual);
    }

    await button("操作").click();
    await expectEvents("action;");
    await button("设置").press("Enter");
    await expectEvents("setting;");
    const feature = toggle("功能开关");
    const setting = toggle("偏好开关");
    await feature.press("Space");
    await expectEvents("feature:true;");
    await setting.press("Enter");
    await expectEvents("setting:false;");
    await feature.click();
    await expectEvents("feature:true;");
    if ((await feature.isChecked()) || !(await setting.isChecked()))
      throw Error("Controlled switches changed without a new checked prop");

    for (const control of [toggle("禁用开关"), button("禁用按钮")]) {
      if (!(await control.isDisabled())) throw Error("Expected a disabled control");
      await control.evaluate((element) => element.click());
      await expectEvents();
    }

    await button("提交").click();
    await expectEvents("submit;");
  } finally {
    await test.close();
  }
}
