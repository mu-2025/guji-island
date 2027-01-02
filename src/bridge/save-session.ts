// Only a build with an account service can opt in. An ordinary profile or a
// copied link alone never grants access to a cloud save.
const target = import.meta.env?.VITE_CLOUD_SAVES;
export const cloudEnabled =
  target === "1" || (!!target && globalThis.location?.origin === "https://" + target);
type Session = { owner: string; id: string; name?: string };
function launch(): Session | undefined {
  if (!cloudEnabled || !globalThis.location || new URLSearchParams(location.search).get("sync") !== "1")
    return;
  try {
    const s = JSON.parse(sessionStorage.getItem("guji-save-v1") ?? "null");
    if (
      s &&
      typeof s.owner === "string" &&
      /^[a-zA-Z0-9_-]{1,64}$/.test(s.owner) &&
      typeof s.id === "string" &&
      /^[a-f0-9-]{36}$/.test(s.id) &&
      (s.name === undefined || (typeof s.name === "string" && s.name.trim() && s.name.length <= 30))
    )
      return s;
  } catch {}
  location.replace("/cloud/");
}
export const session = launch();
