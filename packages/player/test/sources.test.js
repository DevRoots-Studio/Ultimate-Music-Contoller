import assert from "node:assert/strict";
import { test } from "node:test";
import { assertPublicUrl, isInternalAddress } from "../src/sources/direct.js";
import { Sources } from "../src/sources/index.js";
import { cleanTitle, parseSynced } from "../src/sources/lyrics.js";
import { isSpotifyUrl, parseSpotify } from "../src/sources/Spotify.js";
import { formatClock, parseClock } from "../src/sources/track.js";
import { cookieHeader, parseYouTubeUrl, toTrack } from "../src/sources/YouTube.js";

test("YouTube links in every form", () => {
  const id = "dQw4w9WgXcQ";
  for (const link of [
    `https://www.youtube.com/watch?v=${id}&t=3`,
    `https://youtu.be/${id}?si=x`,
    `https://music.youtube.com/watch?v=${id}`,
    `https://m.youtube.com/shorts/${id}`,
    `https://www.youtube.com/live/${id}`,
    `https://www.youtube.com/embed/${id}`,
  ]) {
    assert.equal(parseYouTubeUrl(link)?.videoId, id, link);
  }
  assert.deepEqual(parseYouTubeUrl("https://www.youtube.com/playlist?list=PL1234567890"), {
    videoId: null,
    listId: "PL1234567890",
  });
  assert.equal(parseYouTubeUrl(`https://youtube.com.evil.example/watch?v=${id}`), null);
  assert.equal(parseYouTubeUrl("some words"), null);
});

test("addresses inside the host's network are refused, also behind a name", async () => {
  for (const address of [
    "127.0.0.1",
    "10.1.2.3",
    "192.168.1.1",
    "169.254.169.254",
    "172.20.0.1",
    "::1",
    "fd00::1",
    "::ffff:127.0.0.1",
  ]) {
    assert.equal(isInternalAddress(address), true, address);
  }
  assert.equal(isInternalAddress("1.1.1.1"), false);
  const inside = async () => [{ address: "10.0.0.5" }];
  await assert.rejects(
    assertPublicUrl("https://innocent.example/a.mp3", inside),
    /public internet/,
  );
  await assert.rejects(assertPublicUrl("http://[::1]/a.mp3"), /public internet/);
  await assert.rejects(assertPublicUrl("http://2130706433/"), /public internet/);
  await assert.rejects(assertPublicUrl("file:///etc/passwd"), /web links/);
});

test("both shapes of a YouTube entry become a track", () => {
  const lockup = {
    type: "LockupView",
    content_type: "VIDEO",
    content_id: "dQw4w9WgXcQ",
    content_image: { overlays: [{ badges: [{ text: "3:45" }] }] },
    metadata: {
      title: { text: "Song" },
      metadata: { metadata_rows: [{ metadata_parts: [{ text: { text: "Artist" } }] }] },
    },
  };
  assert.equal(toTrack(lockup).duration, 225);
  assert.equal(toTrack(lockup).artist, "Artist");
  assert.equal(toTrack({ ...lockup, content_type: "PLAYLIST" }), null);
  const video = { video_id: "dQw4w9WgXcQ", title: { text: "S" }, length_text: { text: "1:00:01" } };
  assert.equal(toTrack(video).duration, 3601);
  assert.equal(toTrack({ ...video, upcoming: new Date() }), null);
});

test("cookies.txt becomes a header with YouTube's cookies only", () => {
  const file = [
    "# Netscape HTTP Cookie File",
    ".youtube.com\tTRUE\t/\tTRUE\t0\tA\t1",
    "#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t0\tB\t2",
    ".example.com\tTRUE\t/\tTRUE\t0\tC\t3",
  ].join("\r\n");
  assert.equal(cookieHeader(file), "A=1; B=2");
});

test("Spotify lists are read from the page", () => {
  const entity = {
    name: "Mix",
    trackList: [
      {
        uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
        title: "T",
        subtitle: "A,\u00a0B",
        duration: 5000,
      },
    ],
  };
  const page = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: { pageProps: { state: { data: { entity } } } },
  })}</script>`;
  const { name, tracks } = parseSpotify(page, "x");
  assert.equal(name, "Mix");
  assert.equal(tracks[0].artist, "A, B");
  assert.equal(tracks[0].duration, 5);
  assert.throws(() => parseSpotify("<html>", "x"), /can't be read/);
  assert.equal(
    isSpotifyUrl("https://open.spotify.com/intl-de/track/4cOdK2wGLETKBW3PvgPWqT?x"),
    true,
  );
});

test("a Spotify song finds the right recording, not a cover", async () => {
  const entry = (title, duration) => ({ url: `https://youtu.be/${title}`, title, duration });
  const sources = new Sources({
    ytDlp: {},
    youTube: {
      search: async () => [entry("Song (live)", 200), entry("Song", 201), entry("X", 900)],
    },
  });
  const match = await sources._match({ title: "Song", artist: "A", duration: 200 });
  assert.equal(match.title, "Song");
});

test("a stream is asked for once, and again when it didn't work", async () => {
  let calls = 0;
  const ytDlp = {
    json: async () => {
      calls += 1;
      if (calls === 1) throw new Error("busy");
      return { url: `https://cdn.example/${calls}` };
    },
  };
  const sources = new Sources({ ytDlp, youTube: {} });
  const song = { url: "https://youtu.be/dQw4w9WgXcQ", source: "youtube" };
  await assert.rejects(sources.stream(song));
  assert.equal((await sources.stream(song)).url, "https://cdn.example/2");
  assert.equal((await sources.stream(song)).url, "https://cdn.example/2");
  assert.equal((await sources.stream(song, { fresh: true })).url, "https://cdn.example/3");
});

test("times and titles", () => {
  assert.equal(parseClock("1:02:03"), 3723);
  assert.equal(parseClock("90"), 90);
  assert.equal(parseClock("1:x"), null);
  assert.equal(formatClock(3723), "1:02:03");
  assert.equal(cleanTitle("A - B (Official Video) [4K] | Label"), "A - B");
  assert.deepEqual(parseSynced("[00:01.50] hi\nx"), [{ at: 1.5, words: "hi" }]);
});
