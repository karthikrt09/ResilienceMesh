# DevPost Submission Draft

A draft of the DevPost write-up and the video script. Paste each section into the matching DevPost field, then edit it in your own words. Claims here are limited to what is built and tested (`README.md`, `docs/11_PROGRESS.md`). Deadline: **11 Jan 2027, 8:00 am PT**.

---

## Project name

ResilienceMesh

## Elevator pitch (tagline, 200 characters at most)

One question, four agentic websites: wildfire evacuation risk, fire weather and shelters for any California place, with your approval at every step.

(148 characters; DevPost allows 200.)

## Thumbnail

DevPost shows the thumbnail about 300 px wide, so a close-up reads better than the full page.

- **Recommended:** `docs/images/devpost-thumbnail-mesh.png`, 1280×852 PNG (3:2): the Behind the scenes mesh after Cedar Hollow, with FireScan and ShelterFind lit up and "2 agents used".
- Alternative: `docs/images/devpost-thumbnail.png`, 2400×1600 PNG (3:2): the full page after Cedar Hollow. Use it in the project gallery, where images show large.

Both were captured on the hosted site with the demo assistant (no key).

## Links

- **Site URL (put this first; the judges' check reads the first site link):** https://resiliencemesh.karthikrt-rt.workers.dev/
- FireScan: https://firescan-demo.karthikrt-rt.workers.dev/
- FireWeather: https://fireweather-demo.karthikrt-rt.workers.dev/
- ShelterFind: https://shelterfind-demo.karthikrt-rt.workers.dev/
- Code (Apache-2.0): https://github.com/karthikrt09/ResilienceMesh
- Video: *(YouTube link, once uploaded)*

---

## About the project

Paste the whole of `docs/devpost/about-the-project.md` into DevPost's **About the project** box. It uses DevPost's headings and Markdown (`##` headings, `**bold**`, `_italics_`, `[text](url)` links), in the first person. It contains no `$` signs, which DevPost would read as LaTeX math.

## Additional tools or services (optional field)

Paste `docs/devpost/additional-tools.md` into "Description of any additional tools or services you built while creating your Project".

## Additional info (for judges)

- **Upload a File:** `docs/devpost/ResilienceMesh-judges-guide.pdf` (2 pages: links, a 3-minute test path, how the sites connect, the conformance result, live/demo/simulated, safety). Source: `docs/devpost/judges-guide.html`, printed to PDF with Chromium using standard fonts (Liberation Sans), which Acrobat opens; the site's web font made a PDF that Acrobat refused.
- **URL to your open agentic web site:** https://resiliencemesh.karthikrt-rt.workers.dev/
- **URL to additional tools or services:** https://github.com/karthikrt09/ResilienceMesh

## Where the links go

- **Try it out links** (a separate DevPost field, usually on the Additional info step): one URL per box, ResilienceMesh first, then FireScan, FireWeather, ShelterFind and the GitHub repository. If the form has a **Site URL** question, put ResilienceMesh there. The judges' check reads the first site link it finds and skips GitHub, YouTube and DevPost links.
- **Video demo link:** the YouTube URL only.
- **In the story:** a "Try it" line under the safety note, written as Markdown links: `[ResilienceMesh](https://resiliencemesh.karthikrt-rt.workers.dev/)`.

## Built with

`javascript`, `html`, `css`, `open-agentic-web`, `cloudflare-workers`, `json-schema`, `playwright`, `axe-core`, `leaflet`, `arcgis`, `national-weather-service-api`, `usgs-national-map`, `otari`

---

## Otari question (only if the demo or video uses Otari)

- Otari account email: *(your Otari account email)*
- Feedback (one sentence): "Otari made bring-your-own-key easy to wire into a browser-only site; `alibaba/qwen3-235b-a22b-instruct-2507` finished the Cedar Hollow demo in about 29 seconds, while the default `alibaba/qwen3.8-flash` returned HTTP 502 for me."

---

## Screenshots (DevPost gallery)

Take each at desktop width, with no API key visible anywhere:

1. ResilienceMesh after Cedar Hollow: red status bar, FireScan card and shelters.
2. ResilienceMesh after Laurel Flats: teal bar with the gold fire-weather line.
3. The consent card ("Allow") for a partner site.
4. The Action Review and the simulated hold receipt.
5. FireScan, FireWeather and ShelterFind, each on its own.
6. Behind the scenes: the mesh panel with the partners lit up.

---

## Video script (under 2 minutes)

Rules: browser footage only, **your own voice** (not AI-generated), public on YouTube, no music unless licensed, no agency logos, and do not show the fire.ca.gov site. Use the demo assistant (no key on screen). Before recording, clear the chat (reload) and use "Allow" on each card.

About 270 words at a calm pace. Times are targets.

| Time | On screen | Narration (say it in your own words) |
|---|---|---|
| 0:00–0:12 | ResilienceMesh start page | "When a wildfire is near, the answers you need are on different websites: evacuation orders, fire weather, shelters. ResilienceMesh brings them together, using the Open Agentic Web." |
| 0:12–0:27 | Open Agent sites menu; quickly show FireScan, FireWeather, ShelterFind tabs | "It's four independent agentic websites. FireScan checks evacuation risk, FireWeather checks fire-weather alerts, and ShelterFind lists shelters. Each works on its own for people, and exposes its abilities to other agents." |
| 0:27–0:45 | Press Cedar Hollow · demo; the FireScan consent card; press Allow | "I ask about Cedar Hollow, a fictional demo place. Before ResilienceMesh contacts another site, it asks me: here's FireScan's address and the exact request. Nothing is sent until I allow it." |
| 0:45–1:02 | Red bar appears; ShelterFind card; Allow; shelters | "FireScan reports an evacuation risk signal, with its sources and times. Because there's a risk, it asks ShelterFind for open shelters. Unknown capacity says 'call ahead', never full." |
| 1:02–1:22 | Review a simulated hold → Action Review → Approve → ShelterFind window → Place simulated hold → receipt | "I can request a simulated hold. I review exactly what's sent, approve, and confirm again on ShelterFind's own page. Nothing real is reserved." |
| 1:22–1:38 | Laurel Flats · demo; Allow; teal bar with gold Red Flag line | "For Laurel Flats there's no evacuation signal, so it checks FireWeather instead: a Red Flag Warning means fires could start and spread fast. And unknown never means safe." |
| 1:38–1:52 | Behind the scenes / Activity log; then the `.network.json` in a tab | "Every step is logged. Each site publishes its agent network and runs it in the browser on the official runtime. The demo needs no AI key; visitors can bring their own, and it never leaves their browser." |
| 1:52–2:00 | Back to the start page | "ResilienceMesh: one question, many trusted sites, and you stay in control." |

Tips:

- Record at 1280×720 or 1920×1080, browser zoom 100–110%, no other tabs or bookmarks visible.
- Do one practice run; the demo assistant answers in a few seconds per step.
- Trim pauses in editing so the video stays under 2:00.
