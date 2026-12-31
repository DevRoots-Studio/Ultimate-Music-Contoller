/** Sound effects as ffmpeg filters. `speed` tells how much faster a song passes. */
export const FILTERS = Object.freeze({
  off: { chain: null, speed: 1 },
  bass: { chain: "bass=g=10:f=110:w=0.6,alimiter=limit=0.95", speed: 1 },
  treble: { chain: "treble=g=6,alimiter=limit=0.95", speed: 1 },
  soft: { chain: "dynaudnorm=f=200:g=15", speed: 1 },
  nightcore: { chain: "aresample=48000,asetrate=48000*1.25,aresample=48000", speed: 1.25 },
  vaporwave: { chain: "aresample=48000,asetrate=48000*0.8,aresample=48000", speed: 0.8 },
  surround: { chain: "apulsator=hz=0.09", speed: 1 },
  karaoke: { chain: "stereotools=mlev=0.05", speed: 1 },
});
