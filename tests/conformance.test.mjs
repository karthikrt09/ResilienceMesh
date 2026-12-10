// Repository-level conformance checks for every agent website (spec: Worldwide Agentic
// Web MVP Profile 0.3; official skill agentify-website). Static checks only; the browser
// suites in e2e/ check the same artifacts over HTTP.
// Run: npm run test:unit
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { ROOT } from "./support/site-kit.mjs";

const SITES = [
  { app: "firescan", network: "firescan", front: "firescan_assistant" },
  { app: "shelterfind", network: "shelterfind", front: "shelterfind_assistant" },
  { app: "fireweather", network: "fireweather", front: "fireweather_assistant" },
  { app: "resiliencemesh", network: "resiliencemesh", front: "resiliencemesh_coordinator" },
];
const PUBLIC = (network) => [
  "agent-manifest.json", `${network}.network.json`, "links.json", "agent-mcp.json",
  ".well-known/nsdeploy.json", ".well-known/nsdeploy-agent.json",
];
const runtimeUrl = (rel) => pathToFileURL(path.join(ROOT, "tools/agentify-website/runtime", rel)).href;
const json = async (rel) => JSON.parse(await readFile(path.join(ROOT, rel), "utf8"));

/**
 * Run a repository tool and return its exit status and output.
 *
 * :param args: Arguments to node.
 * :return: {status, output}.
 */
function run(args) {
  const result = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8" });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

test("runtime copies, contracts and official test helpers match their pinned sources", () => {
  const result = run(["tools/sync.mjs", "--check"]);
  assert.equal(result.status, 0, result.output);
});

// The one warning allowed: CRUSE (generative UI, outside the MVP minimum profile) is off on
// purpose, because the pages draw their own verified cards and a model's malformed CRUSE
// block showed as raw text (ADR-028).
const CRUSE_OFF = /^WARNING: No "cruse" block\. The render_cruse tool and generative UI context will be off\.$/;

test("official build_network --check passes with no warnings for both sites (CRUSE off on purpose)", () => {
  for (const site of SITES) {
    const result = run([
      "tools/agentify-website/scripts/build_network.mjs", `apps/${site.app}/${site.app}.hocon`,
      "--manifest", `apps/${site.app}/agent-manifest.json`, "--check",
    ]);
    assert.equal(result.status, 0, result.output);
    const warnings = result.output.split("\n").filter((line) => /WARNING/.test(line));
    assert.deepEqual(warnings.filter((line) => !CRUSE_OFF.test(line.trim())), [], result.output);
    assert.equal(warnings.length, 1, "the CRUSE-off notice is expected exactly once");
  }
});

test("lint passes", () => {
  const result = run(["tools/lint.mjs"]);
  assert.equal(result.status, 0, result.output);
});

test("each site publishes the required public artifacts, its page, runtime and bridge", async () => {
  for (const site of SITES) {
    for (const rel of [
      ...PUBLIC(site.network), "index.html", "site.js", "site-actions.js",
      "runtime/index.js", "runtime/sandbox-worker.js", "bridge/action-bridge.html", "bridge/agent-manifest.json",
    ]) {
      await assert.doesNotReject(access(path.join(ROOT, "apps", site.app, rel)), `${site.app}/${rel} is missing`);
    }
  }
});

test("_headers lets other origins read every public artifact and keeps the bridge frameable", async () => {
  for (const site of SITES) {
    const headers = await readFile(path.join(ROOT, "apps", site.app, "_headers"), "utf8");
    for (const rel of PUBLIC(site.network)) {
      assert.match(headers, new RegExp(`^/${rel.replace(/\./g, "\\.")}\\n\\s+Access-Control-Allow-Origin: \\*`, "m"), `${site.app}: /${rel}`);
    }
    assert.ok(!/^\s+X-Frame-Options/m.test(headers) && !/^\s+Content-Security-Policy:.*frame-ancestors/m.test(headers));
    // Code is cached briefly so repeated bridge frames load fast (ADR-025); pages and
    // agent artifacts are never given a cache lifetime.
    for (const dir of ["runtime", "js", "bridge"]) assert.match(headers, new RegExp(`^/${dir}/\\*\\n\\s+Cache-Control: public, max-age=300$`, "m"), `${site.app}: /${dir}/*`);
    assert.ok(!/^\/(index\.html|agent-manifest\.json|[a-z]+\.network\.json)?\n\s+Cache-Control/m.test(headers), `${site.app}: pages and artifacts keep revalidation`);
  }
});

test("manifests: one network each, mock router by default with a BYOK upgrade, closed peer policy", async () => {
  for (const site of SITES) {
    const manifest = await json(`apps/${site.app}/agent-manifest.json`);
    assert.equal(manifest.networks.length, 1);
    const [entry] = manifest.networks;
    assert.equal(entry.name, site.network);
    assert.equal(entry.front_man, site.front);
    assert.equal(entry.hocon, `./${site.network}.network.json`);
    assert.deepEqual(manifest.llm_router, { base_url: "browser://mock", mock: true, byok_router: "https://api.otari.ai/api/v1" });
    assert.equal(manifest.peer_policy.mode, "closed");
    assert.equal(manifest.actions.bridge, "./bridge/action-bridge.html");
    assert.equal(manifest.linking.exports[0].url, site.network);
    assert.equal(manifest.agent_mcp.available, false);
    assert.ok(!("link_slots" in manifest));
    const links = await json(`apps/${site.app}/links.json`);
    assert.deepEqual(links, { version: 1, networks: { [site.network]: {} } });
  }
});

test("FireScan, FireWeather and ShelterFind call no other site; ResilienceMesh calls only those three", async () => {
  assert.deepEqual((await json("apps/firescan/agent-manifest.json")).allowed_peers, []);
  assert.deepEqual((await json("apps/shelterfind/agent-manifest.json")).allowed_peers, []);
  const firescanNetwork = await json("apps/firescan/firescan.network.json");
  for (const agent of firescanNetwork.tools) assert.ok(!(agent.tools || []).some((ref) => /^https?:/.test(ref)));
  const shelterfindNetwork = await json("apps/shelterfind/shelterfind.network.json");
  for (const agent of shelterfindNetwork.tools) assert.ok(!(agent.tools || []).some((ref) => /^https?:/.test(ref)));
  assert.deepEqual((await json("apps/fireweather/agent-manifest.json")).allowed_peers, []);
  const fireweatherNetwork = await json("apps/fireweather/fireweather.network.json");
  for (const agent of fireweatherNetwork.tools) assert.ok(!(agent.tools || []).some((ref) => /^https?:/.test(ref)));
  const { FIRESCAN, FIREWEATHER, SHELTERFIND } = await import(pathToFileURL(path.join(ROOT, "apps/resiliencemesh/js/config.js")).href);
  assert.deepEqual((await json("apps/resiliencemesh/agent-manifest.json")).allowed_peers, [FIRESCAN.origin, FIREWEATHER.origin, SHELTERFIND.origin]);
  assert.match(FIREWEATHER.origin, /^https:\/\/[^/]+$/, "ResilienceMesh must call FireWeather's hosted https origin.");
  assert.match(FIRESCAN.origin, /^https:\/\/[^/]+$/, "ResilienceMesh must call FireScan's hosted https origin.");
  assert.match(SHELTERFIND.origin, /^https:\/\/[^/]+$/, "ResilienceMesh must call ShelterFind's hosted https origin.");
});

test("spec negatives: validateNetwork rejects a network whose agent names a missing tool", async () => {
  const { AgentNetwork, validateNetwork } = await import(runtimeUrl("kernel.js"));
  const config = await json("apps/resiliencemesh/resiliencemesh.network.json");
  const broken = structuredClone(config);
  broken.tools[0].tools = ["no_such_agent"];
  assert.notDeepEqual(validateNetwork(new AgentNetwork(broken, "resiliencemesh")).errors, []);
  assert.deepEqual(validateNetwork(new AgentNetwork(config, "resiliencemesh")).errors, []);
});

test("spec negatives: a closed peer policy refuses an unlisted origin", async () => {
  const { manifestAllowsPeer } = await import(runtimeUrl("engine.js"));
  const manifest = await json("apps/resiliencemesh/agent-manifest.json");
  assert.equal(manifestAllowsPeer(manifest.allowed_peers[0] + "/firescan", manifest), true);
  assert.equal(manifestAllowsPeer("http://localhost:8081/firescan", manifest), false);
  assert.equal(manifestAllowsPeer("http://localhost:8082/firescan", manifest), false);
  const firescan = await json("apps/firescan/agent-manifest.json");
  assert.equal(manifestAllowsPeer("http://127.0.0.1:8080/resiliencemesh", firescan), false);
});

test("spec negatives: composition cycles and depth over 5 are refused", async () => {
  const { RemoteRegistry } = await import(runtimeUrl("remote.js"));
  const registry = new RemoteRegistry();
  const chain = ["http://127.0.0.1:8080::resiliencemesh", "http://localhost:8081::firescan"];
  assert.throws(() => registry.checkCycle(chain, "http://localhost:8081", "firescan"), (error) => error.code === "COMPOSITION_CYCLE");
  const deep = ["a::1", "b::2", "c::3", "d::4", "e::5"];
  assert.throws(() => registry.checkCycle(deep, "http://f", "6"), (error) => error.code === "COMPOSITION_DEPTH");
  assert.doesNotThrow(() => registry.checkCycle(chain.slice(0, 1), "http://localhost:8081", "firescan"));
});

test("safety copy: every page says demo, not an official warning service, and 911", async () => {
  for (const site of SITES) {
    const page = await readFile(path.join(ROOT, "apps", site.app, "index.html"), "utf8");
    assert.match(page, /Demonstration only/);
    assert.match(page, /not an official emergency-warning service/);
    assert.match(page, /Call 911/);
    assert.match(page, /data-ns-slot="chat"/);
    assert.match(page, /data-ns-slot="settings"/);
  }
});

test("each page sends a restrictive Content-Security-Policy: own scripts only, listed hosts only (spec section 4)", async () => {
  const { readFile } = await import("node:fs/promises");
  const policies = {};
  for (const app of ["firescan", "resiliencemesh", "shelterfind", "fireweather"]) {
    const html = await readFile(new URL(`../apps/${app}/index.html`, import.meta.url), "utf8");
    const match = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
    assert.ok(match, `${app}: CSP meta tag`);
    assert.ok(html.indexOf(match[0]) < html.indexOf("<script"), `${app}: the policy comes before any script`);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, `${app}: no inline script`);
    policies[app] = Object.fromEntries(match[1].split(";").map((part) => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
  }
  for (const [app, policy] of Object.entries(policies)) {
    assert.deepEqual(policy["script-src"], ["'self'"], app);
    assert.deepEqual(policy["object-src"], ["'none'"], app);
    for (const host of ["https://api.otari.ai", "https://openrouter.ai", "https://api.openai.com"]) assert.ok(policy["connect-src"].includes(host), `${app} allows ${host}`);
    if (["firescan", "resiliencemesh"].includes(app)) assert.ok(policy["img-src"].includes("https://basemap.nationalmap.gov"), `${app} map tiles`);
    assert.ok(!policy["connect-src"].includes("*") && !policy["connect-src"].includes("https:"), `${app}: no wildcard connections`);
  }
  for (const host of ["https://services.arcgis.com", "https://services3.arcgis.com", "https://services5.arcgis.com"]) assert.ok(policies.firescan["connect-src"].includes(host), host);
  assert.ok(policies.fireweather["connect-src"].includes("https://api.weather.gov"), "FireWeather reads the NWS alerts API");
  const { FIRESCAN } = await import("../apps/resiliencemesh/js/config.js");
  assert.ok(policies.resiliencemesh["connect-src"].includes(FIRESCAN.origin) && policies.resiliencemesh["frame-src"].includes(FIRESCAN.origin), "RM may reach FireScan and frame its bridge");
  const { SHELTERFIND, FIREWEATHER } = await import("../apps/resiliencemesh/js/config.js");
  assert.ok(policies.resiliencemesh["connect-src"].includes(FIREWEATHER.origin) && policies.resiliencemesh["frame-src"].includes(FIREWEATHER.origin), "RM may reach FireWeather and frame its bridge");
  assert.ok(policies.resiliencemesh["connect-src"].includes(SHELTERFIND.origin) && policies.resiliencemesh["frame-src"].includes(SHELTERFIND.origin), "RM may reach ShelterFind and frame its bridge");
});

test("AI provider notices: both pages say AI answers can be wrong, keys go only to the visitor's provider, and no Mozilla affiliation (Otari terms review, ADR-022)", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const app of ["firescan", "resiliencemesh", "shelterfind", "fireweather"]) {
    const text = (await readFile(new URL(`../apps/${app}/index.html`, import.meta.url), "utf8")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    assert.match(text, /Experimental AI demo\. AI answers can be wrong/, app);
    assert.match(text, /directly from your browser to that provider with your own key/, app);
    assert.match(text, /call 911/, app);
    assert.match(text, /not affiliated with or endorsed by Mozilla or Mozilla\.ai/, app);
  }
});

