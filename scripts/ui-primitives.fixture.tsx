// Bundle into checks/ only. Exercise the actual React controls in an isolated browser form.
import { createRoot } from "react-dom/client";
import { Button, Switch } from "../src/ui/primitives/functional";
import { SettingsButton, SettingsSwitch } from "../src/ui/primitives/configuration";

const events = document.createElement("output");
const host = document.createElement("div");
document.body.append(host, events);
function record(event: string) {
  events.textContent += event + ";";
}

createRoot(host).render(
  <form
    onSubmit={(event) => {
      event.preventDefault();
      record("submit");
    }}
  >
    <Button onClick={() => record("action")}>操作</Button>
    <SettingsButton onClick={() => record("setting")}>设置</SettingsButton>
    <Switch label="功能开关" checked={false} onCheckedChange={(next) => record("feature:" + next)} />
    <SettingsSwitch label="偏好开关" checked onCheckedChange={(next) => record("setting:" + next)} />
    <Switch label="禁用开关" checked={false} disabled onCheckedChange={() => record("unexpected")} />
    <Button disabled onClick={() => record("unexpected")}>禁用按钮</Button>
    <Button type="submit">提交</Button>
  </form>,
);
