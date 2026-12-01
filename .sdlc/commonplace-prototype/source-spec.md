Commonplace helps people turn screenshots, saved videos, reading, and AI conversations into a searchable personal knowledge base. Its first job is to help the user decide what deserves attention. Its second is to preserve the useful material, show where it came from, and connect it to ideas the user already knows.

# Who it serves

The initial user is a self-directed learner or builder who saves useful material across apps and rarely revisits it. They want to know whether a video is worth watching, which part to watch, and whether a more authoritative source answers the same question. They also want to retrieve an idea later even when they can’t remember where they saw it.

# Core workflow

1. **Capture.** Import an image or file, share a link, or select items from an authorized export. Keep the original artifact or source link alongside the capture.

2. **Extract.** Read image text and URLs. For video, use accessible speech, captions, and on-screen text, with timestamps where available. Preserve available provenance, including creator, original post date, or capture date when the source supplies it.

3. **Review.** Show the original beside the extraction. For videos, lead with the viewing recommendation and the evidence behind it. Let the user correct the draft and decide what to keep.

4. **Connect.** Suggest related notes with a reason, such as a shared concept or cited source. Let the user add or remove links. Show backlinks and the graph of saved connections.

5. **Retrieve.** Search titles, text, tags, and links. Open the note, jump to the relevant moment, or follow the original source. Export saved notes and attachments as Markdown with Obsidian-compatible wiki links.

# Viewing recommendations

| Verdict | When it applies |
| - | - |
| Watch | The material is relevant to the user’s goal and stays useful throughout. |
| Skim | A specific segment delivers the useful material. Show its timestamp or range. |
| Go to the source | A checked reference answers the same question and the video adds little. Show the link and what it supports. |
| Skip | The material reviewed offers little for the stated goal. Explain why. |
| Not enough evidence | The app has only metadata or a caption, or the judgment depends on footage it could not inspect. |

Each assessment names the user’s goal and what was reviewed. A transcript can support judgments about spoken content. A judgment about a visual demo requires inspecting the relevant footage. When the library has been checked, show what the video adds or link the existing note that covers it.

Keep **watch value** and **claim support** distinct. A useful demonstration can accompany an overstated headline. For an important claim, cite the timestamp when available and say what the evidence supports, contradicts, or leaves unverified. Use official documentation for tool behavior, original research for study findings, and independent comparisons for comparative performance. Record sponsorship as context when it matters.

**Example.** A talk about AI coding has a useful six-minute game demo and a broad keynote framing. For someone building Commonplace, return **Skim · 10:38–16:40**, explain how the demo exposes decisions an agent made, and scope the evidence to the speaker’s game. [Example talk](https://youtu.be/xRJMiaUoD_8?t=638)

# Runtime rules

The viewing classifier loads an editable Markdown decision table at runtime. The first matching row determines the verdict and reason. The file defines the review signals and guidance alongside the table. Edits take effect on the next classification in the served app, and a custom Markdown file can override the default in the current tab. Invalid rules surface an error.

The prototype uses findings entered by the reviewer. A later version can populate those findings from transcripts, inspected frames, checked references, and saved notes while retaining the same readable rules. The standalone demo embeds a default rules snapshot and accepts a custom file.

# Source roadmap

| Source | Proposed capture and processing |
| - | - |
| Camera roll and folders | Keep the image picker. Explore authorized folder or device capture for new screenshots. |
| Instagram | Import the Saved data export for the backlog and accept shared Reel links for new captures. Use available captions, creator details, and post dates. Accept an uploaded clip when media from the link is inaccessible. An optional MCP can enrich public post metadata. |
| Web pages | Add an explicit browser save action for the URL, title, and selected text. Explore opt-in visit capture for chosen sites. Fetch page content only when access permits. |
| YouTube | Save individual videos and import watch history from Google Takeout. Keep the watch date when present and attach timestamped excerpts when a transcript is available. |
| ChatGPT and Claude | Import selected conversations or excerpts from user-provided exports and accept pasted or shared material. Preserve decisions, open questions, and references with the source title and link when available. |

Source permissions should match the capture the user selects. History and conversation imports should let the user choose material for review before it enters the library. Keep dates labeled by meaning, such as when an item was published or when the user saved it.

# Prototype and proposed delivery

**Available in the prototype.** Image upload with English OCR, detected URLs, a review inbox, editable notes, search, related-note suggestions based on shared words and tags, backlinks, a graph, and Markdown export. Notes and attachments live in the current browser. Supported desktop browsers can watch a selected folder while the tab is open. The **Worth watching?** panel classifies manually entered findings against configurable Markdown rules.

**Proposed next release.** Add explicit web and video capture, video upload with optional source URL and caption, and transcript-backed review. Start with controlled examples to validate watch value and claim support. Add selected chat imports and backlog imports once the review flow works across sources.

**Later.** Evaluate ongoing capture for supported sources, account integrations, and deeper retrieval across media. Unattended camera-roll access and continuous Instagram Saved sync depend on a viable permission and data path.

# Acceptance cases and success measures

- A screenshot with a resource URL becomes an editable draft with the original image, extracted text, and clickable resource. After review, the note is searchable and exports with its attachment.

- A long talk with one relevant demo receives **Skim** and a timestamp when the segment is known. A title-only capture receives **Not enough evidence**.

- A video with a useful technique and an unsupported headline gets separate judgments for watch value and claim support. A tutorial that adds little beyond a checked official guide points to that guide.

- An edited Markdown rule changes the next classification without a rebuild. An invalid rule produces a readable error.

- A note linked to another saved item can be reached from both the relationship view and the backlink. A repeated idea can point the user to the note they already have.

For a pilot, track how often reviewers agree with the viewing recommendation, how often important claims have usable evidence links, and how quickly users can retrieve a saved idea. Establish targets after testing the first set of examples.

# Open decisions

- Which capture surface should come first after the browser prototype: a desktop extension or a mobile share action?

- Which media and transcript providers cover the initial sources under acceptable access and cost constraints?

- Should the library remain browser-local as it grows, or should users be able to opt in to cross-device sync?

- Which topics and goals should inform relevance by default, and how should users update them?
