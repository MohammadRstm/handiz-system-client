// Writes the speech model's worker ("Hey Proton", src/domains/shared/proton/wake) to public/vosk/vosk-worker.js, from
// the copy vosk-browser carries inside itself. The library would start it from a blob: address, where it inherits the
// app's content security policy; its WebAssembly glue needs to make functions from strings (new Function), which that
// policy rightly refuses. Served as a file of its own, the worker gets a policy of its own that allows it, and only it
// (deploy/nginx/default.conf.template). Runs before `npm run dev` and `npm run build`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const library = readFileSync(new URL("../node_modules/vosk-browser/dist/vosk.js", import.meta.url), "utf8");
const marker = "createBase64WorkerFactory('";
const start = library.indexOf(marker, library.indexOf("function createBase64WorkerFactory") + marker.length);
if (start < 0) throw new Error("vosk-browser no longer carries its worker as before: check scripts/vosk-worker.mjs.");
const encoded = library.slice(start + marker.length, library.indexOf("'", start + marker.length));
const source = Buffer.from(encoded, "base64").toString("latin1");
// the library drops the first line (its loader's banner) the same way
const worker = source.substring(source.indexOf("\n", 10) + 1);

mkdirSync(new URL("../public/vosk/", import.meta.url), { recursive: true });
writeFileSync(new URL("../public/vosk/vosk-worker.js", import.meta.url), worker, "latin1");
console.log(`public/vosk/vosk-worker.js: ${(worker.length / 1024 / 1024).toFixed(1)} MB`);
