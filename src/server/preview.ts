import { realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { join, sep } from "node:path";
import sirv from "sirv";
import { publicSite } from "../../extension/form.js";

const base = new URL(publicSite).pathname;

export async function preview() {
  const root = await realpath("out");
  const serve = sirv(root, {
    dev: true,
    extensions: [],
    setHeaders: (response) => response.setHeader("Cache-Control", "no-store"),
  });
  return createServer(async (request, response) => {
    const missing = () => {
      response.writeHead(404).end();
    };
    try {
      const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
      if (
        !path.startsWith(base) ||
        !["GET", "HEAD"].includes(request.method ?? "")
      )
        return missing();
      const file = decodeURIComponent(path.slice(base.length)) || "index.html";
      if (
        /[\\%?#:]/.test(file) ||
        file.split("/").some((name) => name.startsWith("."))
      )
        return missing();
      const target = await realpath(join(root, file));
      if (!target.startsWith(root + sep)) return missing();
      request.url = `/${file}`;
      serve(request, response, missing);
    } catch {
      missing();
    }
  });
}

if (import.meta.main) {
  const server = await preview();
  server.listen(3010, "127.0.0.1", () =>
    console.log(`http://127.0.0.1:3010${base}`),
  );
}
