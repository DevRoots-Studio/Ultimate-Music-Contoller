export function emojiText(bot, key, fallback) {
  return bot?.getEmoji?.(key, fallback) || fallback;
}

export function emojiComponent(bot, key, fallback) {
  return bot?.getEmoji?.(key, fallback, { asComponent: true }) || fallback;
}

export function emojiLine(bot, key, fallback, message) {
  return `${emojiText(bot, key, fallback)} | ${message}`;
}

export default {
  emojiText,
  emojiComponent,
  emojiLine,
};
