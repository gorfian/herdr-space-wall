import { appHome, exec, readTextFile, window } from "herdr";

const home = () => appHome().replace(/\\/g, "/").replace(/\/+$/, "");
export async function local(info, payload) {
  if (!Number.isInteger(info?.port) || info.port < 1 || info.port > 65535 || !/^[a-f0-9]{64}$/.test(info.key))
    throw Error("Reader unavailable");
  const res = await fetch("http://127.0.0.1:" + info.port + "/v1", {
    method: "POST",
    headers: { "X-Recall": info.key, "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, ui: true }),
  });
  if (!res.ok) throw Error("Reader unavailable");
  return res.json();
}

export async function connect() {
  const root = home() + "/recall";
  const py = window()?.platform === "windows" ? "pythonw" : "python3";
  if (!(await readTextFile(root + "/settings.json"))) throw Error("No collections");
  // Reuse a warm endpoint before starting an interpreter.
  try {
    const prior = JSON.parse(await readTextFile(root + "/runtime.json"));
    const status = await local(prior, { op: "status" });
    if (status.schema === 1) return [prior, status];
  } catch (_) {}
  const start = await exec(py, ["-B", home() + "/mods/recall/recall.py", "--home", root, "ensure"], {
    timeout: 16000,
  });
  if (start.code !== 0) throw Error("Reader did not start");
  const info = JSON.parse(await readTextFile(root + "/runtime.json"));
  return [info, await local(info, { op: "status" })];
}
