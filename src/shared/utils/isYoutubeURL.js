function isYoutubeUrl(url) {
  if (!url || typeof url !== "string") {
    return {
      isValid: false,
      isPlaylist: false,
      videoId: null,
      playlistId: null,
    };
  }

  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.replace("www.", "");

    if (!["youtube.com", "m.youtube.com", "youtu.be"].includes(hostname)) {
      return {
        isValid: false,
        isPlaylist: false,
        videoId: null,
        playlistId: null,
      };
    }

    const searchParams = urlObj.searchParams;
    const pathname = urlObj.pathname;

    const playlistId = searchParams.get("list") || null;
    const isPlaylist = !!playlistId;

    let videoId = null;

    if (hostname === "youtu.be") {
      videoId = pathname.slice(1).split("/")[0];
    } else {
      videoId = searchParams.get("v");
      if (!videoId && pathname.includes("/embed/")) {
        videoId = pathname.split("/embed/")[1].split("/")[0];
      }
      if (!videoId && pathname.includes("/v/")) {
        videoId = pathname.split("/v/")[1].split("/")[0];
      }
      if (!videoId && pathname.includes("/shorts/")) {
        videoId = pathname.split("/shorts/")[1].split("/")[0];
      }
    }

    if (videoId) {
      videoId = videoId.split("?")[0].split("&")[0];
    }

    return {
      isValid: true,
      isPlaylist,
      videoId: videoId || null,
      playlistId,
    };
  } catch {
    return {
      isValid: false,
      isPlaylist: false,
      videoId: null,
      playlistId: null,
    };
  }
}

export { isYoutubeUrl };
