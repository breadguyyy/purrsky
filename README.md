# Purrskyyy

Opinionated personal fork of [uwx/purrsky](https://github.com/uwx/purrsky) → [Witchsky](https://tangled.org/jollywhoppers.com/witchsky.app) → [social.daniela.lol / deer-social](https://github.com/kittibytess/deer-social) → [bluesky-social/social-app](https://github.com/bluesky-social/social-app), focused on pulling together ATProto ecosystem apps and standards into one client.

<a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/breadguyyy/purrsky">
<img src="https://raw.githubusercontent.com/ImranR98/Obtainium/main/assets/graphics/badge_obtainium.png"
alt="Get it on Obtainium" height="54" /></a>

> **Push notifications:** Because fork builds don't use Bluesky's proprietary push backend, pair Purrskyyy with [Courier](https://courier.social) ([source](https://tangled.org/courier.selfhosted.social/courier)) for real-time push notifications across Bluesky, Colibri, and the wider ATmosphere (supports UnifiedPush on de-Googled Android, FCM, and APNs; private Bluesky DMs aren't supported).

---

## Added in `breadguyyy/purrsky`

- **Hosted native OAuth**: GitHub Pages workflow publishing native/web client metadata (`io.github.breadguyyy:/auth/callback`) with optional permission scopes for `forums` (`include:at.redth.authParticipate`) and `standard` (`site.standard.*`, `blob:image/*`).
- **Agnostic ATProto Forums**: pluggable provider architecture with `redth.at` (`at.redth.forum`) support, community/thread views, feed embed routing, interactive ATProto Space voting/nested replies/post composer (gated behind `OAuthPermissionGate` with graceful Spaces-unavailable notices), and Bluesky/article cross-sharing.
- **Native `standard.site` blogging (`src/features/articles`)**: native reader and publication-aware composer supporting **Leaflet**, **pckt**, **Offprint**, and **Markpub** Markdown. Includes shared PDS/PLC resolution, syntax-highlighted code blocks, live inline Bluesky post previews, Profile **Articles** tab, live conversion-issue warnings, PDS subscriptions & recommendations synced with Atmosphere cards, MMKV drafts, cover image upload, Bluesky cross-posting with `associatedRefs`, and direct routing from Bluesky `StandardSiteEmbed`, Atmosphere `Document`, and forum article cards.
- **Native `foryou.club` integration (`src/features/foryou`)**: cross-ATProto **Atmosphere** feed (routes `standard.site` articles straight to the native reader), **Stats** dashboard, official **Feeds** directory with 1-tap Pin/Unpin, post menu tools (**Why recommended**, **Find context**, **Mute author in For You**, **Don't use this like**, **Dislike reply**, opt-in Turbo **AI Translate**), composer opt-in Turbo **AI Alt Text**, smart **Top** reply sorting (presets + custom weights + Personal Space `club.foryou.preferences` label-demotion rules with local fallback), and unified **For You settings**.
- **Grouped ecosystem navigation**: visually separates ATProto apps (`Minis`, `Drive`, `Forums`, `Articles`, `For You`, `News`) in the Drawer and LeftNav.
- **Nuclear-block thread recovery**: recovers blocked ancestors and detached replies in thread views directly from PDS/records.
- **Chat tab cleanup**: removes the Colibri unread dot from the Chat tab so only the ping/DM counter is shown.
- **Performance & fixes**:
  - Cherrypicked `bluesky-social/social-app#12845` (stop lists re-measuring every row when one mounts).
  - Native numeric count caching (`cachedFormat`), skipped redundant decoration re-renders, and memoized Colibri muted set.
  - Android lightbox black-screen fix (merged upstream as `uwx/purrsky#4` and opened as `bluesky-social/social-app#12897`).

---

## From Purrsky (`uwx/purrsky`) & Cherrypicks

Includes merges and feature integrations inspired by or cherrypicked from **`chaos-social`**, **`ceesky`**, **Eurosky / `mu.social`**, **Colibri (`colibri.social`)**, **TOKIMEKI**, **Bluemoji**, **Wafrn**, **`teal.fm`**, **Smoke Signal**, **`poll.blue`**, and **`atfile` / `atpaste`**.

### Writing & posts
- **Parfait & `blog.pckt` rich text**: `**bold**`, `*italic*`, `~~strike~~`, inline code, `||spoilers||`, `__underline__`, `==highlight==`, syntax-highlighted fenced code blocks, and live composer preview.
- **Masked facets**: `[label](url)` links, `@handle`/`did:` mentions, `:emoji:` custom emoji, and `#tag`/`$TICKER` masked hashtags that survive editing/redrafting.
- **Bluemoji**: verified PDS-backed custom emoji, animated emoji, picker & autocomplete, reactions (strip, dialog, notifications), shareable packs with bulk upload & licence checks, configurable AppView.
- **Post decoration workbench**: composer stickers & packs (GeoCities, pixel, 3D GIFs), colors, inline text effects, post skins, viewer-local sticker packs, and searchable catalog.
- **Interactions**: interoperable dislikes with Constellation-backed inbox, optional Wafrn bite/explode/atpoke actions, and optional **Muffin button**.
- **TOKIMEKI bookmarks**: bookmarks, editable bookmark lists, list pages, and configurable AppView.
- **Games as tiles**: attach Flash (Ruffle), VNDS, and TIC-80 games as DASL tiles.
- **Reading helpers**: "Read as one post" thread reader (brackets, inline reply reveal, keyboard nav), same-author thread post numbers, and **Seen posts** filtering/history.
- **Drive**: public and passphrase-encrypted (`age`/`zlib`) files and Markdown/syntax-highlighted pastes, private ATProto Space storage, shareable links.
- **On-device AI & translation**: local alt text generation and OCR (WebGPU/WASM/native, Indra OCR, custom prompts/hosted providers); automatic translation via Mozilla on-device (default) or MyMemory.

### Profiles, themes & personalization
- **Profile decorations (`social.mu.deco.settings`)**: avatar frames, shapes (circle/square/squircle/hexagon), animated avatars, display-name gradients/colors/outlines, Google Fonts, and profile themes, with viewer ignore toggles.
- **Theme library**: create, edit, publish, save, remix, and share themes; gallery, update checks, built-in Purrsky & **Mu** light/dark variants (Pink, Blue, Orange, Green, Purple).
- **Badges & links**: Fictionkin, PVP, and MDNI (🔞) badges; custom link icons and drag-to-reorder profile links.
- **Companions & extras**: optional web-only Oneko cat, bottom-screen pet companion (shared Atmochi pets), blur hidden attachments, and rich-text tag gradients for bridged Wafrn posts.

### Reading, media, Colibri & moderation
- **Colibri chat**: Spaces, channels, threads, DMs, voice participant views, and invite links.
- **Desktop & media**: multi-column Deck layout, media-only grid, masonry/swipeable lightbox with desktop replies beside image, desktop notification inbox with mark-all-read, and optional `teal.fm` now-playing status.
- **Moderation & visibility**: anonymous see-through blocked quotes, blocked accounts' messages in group chats, hidden lists, hide custom emoji reactions, and a 200-labeler cap.

### News, mini-apps & infrastructure
- **News hub v2** *(build-flag opt-in)*: clustered stories, Dutch news backend, editorial on-protocol frontpages, supplements/dossiers, outlet directory, and RSS fallback.
- **Topics** *(build-flag opt-in)*: single topic per new thread with topic pages and feeds.
- **DASL tiles & mini-apps**: inline web tiles, Apps tab, install/uninstall, author verification, and catalogue/recommendations.
- **3D Worlds**: Bevy runtime, physics, scripting, MToon avatars, XR, meshlet HZB rendering, and iroh P2P with hybrid ECDSA P-384 / ML-DSA-65 envelopes.
- **Service config**: default Eurosky verifier trust option, Eurosky AppView preset, custom Bluemoji/TOKIMEKI AppViews, and configurable tag-search server.

---

## From Witchsky (`witchsky.app`) & Deer (`deer-social`)

Built on top of `bluesky-social/social-app`:

- **Core tweaks**: custom branding, themes/hue slider/Material You, OAuth login, account switcher sort/filter, hold/right-click interaction buttons to act as another account, custom "post" phrase, `witchsky.app`/`bsky.app` share links, `stream.place` embeds, configurable ATProto explorer/Skythread/bridged fedi links, delete & redraft, alt-text-required & autoplay-off defaults, deleted/deactivated chat threads, unique repost icons, repost carousels, video downloads, [CSS userstyle hooks](./docs/userstyles.md), stay on page when switching accounts, "Mutuals" label, pet label, no `30+` unread badge cap, and no age assurance or geo-blocks.
- **Runes settings**:
  - **Menus**: custom ATProto explorer name/link, Clearsky profile link.
  - **Badges**: custom & AppView trusted verifiers, PDS badges (with Bluesky-host hide toggle), favicon service.
  - **Impressions**: Hidden / Lite / Visible / Exact display for post counts, profile counts, "Followed by" avatars, and "Follows you" label.
  - **Usability**: feed fallback/tab/composer/top-button/plus-icon/unrepliable-post toggles; profile handles vs DIDs, domain links, Germ DM button, standard labeler UI, hide similar accounts; `go.bsky.app` redirect, hide follow buttons, follow confirm, disable email reminder.
  - **Display**: "Also liked" recommendations, compact account switcher & posts, client-used badge, blur hidden attachments, custom post phrase, thumbnail/full-size/download image formats & small PNG loading.
  - **Infrastructure**: translation providers (Google, Kagi, Papago, LibreTranslate + custom instance), image CDN, PLC directory, Constellation instance, custom AppView DID.
  - **Settings sync**: cloud push/load, optional OpenRouter API key sync.
  - **Extra**: direct PDS quote recovery, auto-like reposts, disable via-repost notifications, Discover debug context, omit `via` field, developer mode, feature gates.

---

## Build, Forking & License

This is a personal, unofficial build—not endorsed by Bluesky, Witchsky, or upstream Purrsky. Do not report fork-specific bugs upstream.

- **Build instructions**: [./docs/build.md](./docs/build.md) (Nix users can use `flake.nix` for web builds).
- **License**: [./LICENSE](./LICENSE) (MIT for source code; see Bluesky's [software patent non-aggression pledge](https://bsky.social/about/blog/10-01-2025-patent-pledge)).
- **Assets & notices**: third-party artwork, icons, fonts, and trademarks are carved out in [./ASSETS.md](./ASSETS.md); required attributions live in [./NOTICE.md](./NOTICE.md).
