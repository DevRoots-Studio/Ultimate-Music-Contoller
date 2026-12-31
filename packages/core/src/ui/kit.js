/**
 * Small functions that return Discord components as plain API objects. Plain objects support every
 * component as soon as Discord does, and a test can read them.
 *
 * Messages are always "Components V2": text is a component too, and a message has no `content`.
 */
import { ButtonStyle, ComponentType, MessageFlags } from "discord.js";
import { ACCENT } from "@umc/brand";
import Config from "../config/config.js";
import { truncate } from "../utils/helpers.js";

export const TONE = {
  brand: ACCENT,
  success: 0x1ad688,
  info: 0x8cf2c5,
  warning: 0xf5b83d,
  danger: 0xf0524f,
  muted: 0x4b5a53,
};

/** Replaces the brand colour. @param {string | null} hex for example "#1ad688" */
export function setAccent(hex) {
  TONE.brand = hex ? Number.parseInt(hex.slice(1), 16) : ACCENT;
}

const list = (items) => items.flat(3).filter(Boolean);

/** A custom emoji ("<:name:id>") or a character, in the form that buttons and options want. */
function emojiOf(value) {
  if (!value) return undefined;
  if (typeof value === "object") return value;
  const custom = /^<(a?):(\w+):(\d+)>$/.exec(value);
  return custom ? { animated: custom[1] === "a", name: custom[2], id: custom[3] } : { name: value };
}

/** Makes text from users and song titles safe: no formatting, no links, no mentions. */
export function plain(value, maxLength = 200) {
  return truncate(String(value ?? "").replace(/\s+/g, " "), maxLength)
    .replace(/([\\*_~`|>[\]()#-])/g, "\\$1")
    .replace(/@/g, "@\u200b")
    .replace(/<(?=[#@:/a])/g, "<\u200b");
}

/** A link whose text can't break out of it. */
export function linked(label, url, maxLength = 100) {
  const text = plain(label, maxLength);
  return /^https?:\/\/[^\s<>]+$/.test(url ?? "")
    ? `[${text}](<${url.replace(/[()]/g, encodeURIComponent)}>)`
    : text;
}

/** SQLite writes "2026-12-31 18:00:00" and means UTC. */
const toDate = (value) =>
  new Date(
    typeof value === "string" && /^\d{4}-\d\d-\d\d \d\d:/.test(value)
      ? `${value.replace(" ", "T")}Z`
      : value,
  );

/** Discord shows this in everyone's own language and time zone. */
export const timestamp = (date, style = "f") =>
  `<t:${Math.floor(toDate(date).getTime() / 1000)}:${style}>`;

export const text = (...lines) => {
  const content = lines.flat().filter(Boolean).join("\n");
  return content ? { type: ComponentType.TextDisplay, content: truncate(content, 3_900) } : null;
};

export const heading = (title, subtitle) => text(`## ${title}`, subtitle && `-# ${subtitle}`);

export const divider = ({ large = false, line = true } = {}) => ({
  type: ComponentType.Separator,
  divider: line,
  spacing: large ? 2 : 1,
});

/** Text with a picture or a button beside it. Without either it is plain text. */
export function section(lines, accessory) {
  const texts = (Array.isArray(lines) ? lines : [lines])
    .map((line) => (typeof line === "string" ? text(line) : line))
    .filter(Boolean)
    .slice(0, 3);
  return accessory ? { type: ComponentType.Section, components: texts, accessory } : texts;
}

/** `alt` is read aloud by screen readers. */
export const thumbnail = (url, alt) =>
  url
    ? {
        type: ComponentType.Thumbnail,
        media: { url },
        description: alt ? truncate(alt, 1024) : undefined,
      }
    : undefined;

export const gallery = (...items) => {
  const media = list(items).map((item) =>
    typeof item === "string"
      ? { media: { url: item } }
      : {
          media: { url: item.url },
          description: item.alt ? truncate(item.alt, 1024) : undefined,
        },
  );
  return media.length ? { type: ComponentType.MediaGallery, items: media.slice(0, 10) } : null;
};

const STYLES = {
  primary: ButtonStyle.Primary,
  secondary: ButtonStyle.Secondary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
};

/** Give a button without a `label` an `emoji`, and only where its meaning is obvious. */
export const button = ({ id, label, emoji, style = "secondary", disabled = false }) => ({
  type: ComponentType.Button,
  custom_id: id,
  label: label ? truncate(label, 80) : undefined,
  emoji: emojiOf(emoji),
  style: STYLES[style],
  disabled,
});

export const linkButton = ({ url, label, emoji }) => ({
  type: ComponentType.Button,
  style: ButtonStyle.Link,
  url,
  label: truncate(label, 80),
  emoji: emojiOf(emoji),
});

export const row = (...components) => {
  const items = list(components);
  return items.length ? { type: ComponentType.ActionRow, components: items } : null;
};

/** As many rows as the buttons need. */
export function rows(...components) {
  const items = list(components);
  const result = [];
  for (let index = 0; index < items.length; index += 5)
    result.push(row(items.slice(index, index + 5)));
  return result;
}

export const option = ({ value, label, description, emoji, selected = false }) => ({
  value,
  label: truncate(label, 100),
  description: description ? truncate(description, 100) : undefined,
  emoji: emojiOf(emoji),
  default: selected || undefined,
});

/** A list to choose from. Discord allows 25 options; page longer lists. */
export const select = ({ id, placeholder, options, min = 1, max = 1, disabled = false }) =>
  options.length
    ? row({
        type: ComponentType.StringSelect,
        custom_id: id,
        placeholder: placeholder ? truncate(placeholder, 150) : undefined,
        options: options.slice(0, 25).map(option),
        min_values: min,
        max_values: Math.min(max, options.length, 25),
        disabled,
      })
    : null;

const PICKERS = {
  user: ComponentType.UserSelect,
  role: ComponentType.RoleSelect,
  channel: ComponentType.ChannelSelect,
};

const picker = ({ id, kind, placeholder, channelTypes, selected, min = 1, max = 1, required }) => ({
  type: PICKERS[kind],
  custom_id: id,
  placeholder,
  min_values: min,
  max_values: max,
  channel_types: channelTypes,
  default_values: selected?.length
    ? [selected].flat().map((entry) => ({ id: entry, type: kind }))
    : undefined,
  required,
});

/** Lets someone choose a real user, role or channel instead of typing an ID. */
export const pick = (options) => row(picker(options));

/**
 * Buttons, with less used actions behind a "more" menu.
 * @param {object[]} buttons at most four when there is a menu
 * @param {{ label?: string, items: { id?: string, url?: string, label: string, description?: string, emoji?: string, danger?: boolean, disabled?: boolean }[] }[]} [menu]
 */
export function actions(buttons, menu = []) {
  const groups = menu
    .map((group) => ({ ...group, items: list(group.items) }))
    .filter((group) => group.items.length);
  if (groups.length === 0) return rows(buttons);

  if (!Config.DISCORD.NEW_COMPONENTS) {
    return rows(
      buttons,
      groups.flatMap((group) =>
        group.items.map((item) =>
          item.url
            ? linkButton(item)
            : button({ ...item, style: item.danger ? "danger" : "secondary" }),
        ),
      ),
    );
  }

  return row(buttons, {
    type: ComponentType.OverflowMenu,
    groups: groups.map((group) => ({
      label: group.label,
      components: group.items.map((item) => ({
        type: ComponentType.MenuActionItem,
        style: item.url ? 3 : item.danger ? 2 : 1,
        label: truncate(item.label, 80),
        description: item.description ? truncate(item.description, 100) : undefined,
        emoji: emojiOf(item.emoji),
        disabled: item.disabled ?? false,
        ...(item.url ? { url: item.url } : { custom_id: item.id }),
      })),
    })),
  });
}

/**
 * Parts that open and close. Opening one needs no request, so it is instant.
 * @param {{ label: string, description?: string, expanded?: boolean, components: object[] }[]} items at most ten
 */
export function collapsible(items) {
  const parts = list(items)
    .map((item) => ({ ...item, components: list(item.components) }))
    .filter((item) => item.components.length);
  if (parts.length === 0) return null;
  if (!Config.DISCORD.NEW_COMPONENTS) {
    return parts.flatMap((item) => [
      text(`**${item.label}**`, item.description && `-# ${item.description}`),
      ...item.components,
    ]);
  }
  return {
    type: ComponentType.Collapsible,
    items: parts.slice(0, 10).map((item) => ({
      label: truncate(item.label, 100),
      description: item.description ? truncate(item.description, 100) : undefined,
      expanded: item.expanded || undefined,
      components: item.components,
    })),
  };
}

/** A box with a coloured edge around its contents. */
export const card = (tone, ...components) => ({
  type: ComponentType.Container,
  accent_color: typeof tone === "number" ? tone : TONE[tone],
  components: list(components),
});

/** A message that never notifies anyone by accident. */
export function message(components, { files } = {}) {
  return {
    components: list(Array.isArray(components) ? components : [components]),
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
    ...(files?.length ? { files } : {}),
  };
}

const MARK = { success: "✅", danger: "⛔", warning: "⚠️", info: "ℹ️" };

/** One short statement. The sign and the words say what the colour says. */
export const notice = (tone, title, ...details) =>
  message(card(tone, text(`${MARK[tone] ?? ""} **${title}**`.trim(), ...details)));

const PAGER = {
  previous: "Previous",
  next: "Next",
  page: (page, pages) => `Page ${page} of ${pages}`,
};

/** Previous and next, with the page between them. */
export function pager({ id, page, pages, labels = PAGER }) {
  if (pages <= 1) return null;
  return row(
    button({ id: `${id}:${page - 1}`, label: labels.previous, emoji: "◀️", disabled: page <= 0 }),
    button({ id: `${id}:now`, label: labels.page(page + 1, pages), disabled: true }),
    button({
      id: `${id}:${page + 1}`,
      label: labels.next,
      emoji: "▶️",
      disabled: page >= pages - 1,
    }),
  );
}

/** The part of a list that belongs on a page. A page that no longer exists becomes the last one. */
export function paginate(items, page, size) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  return { page: current, pages, items: items.slice(current * size, (current + 1) * size) };
}

/** Text and filled blocks, for example "▰▰▰▱▱▱▱▱▱▱". */
export function bar(ratio, length = 12) {
  const filled = Math.round(Math.min(Math.max(ratio || 0, 0), 1) * length);
  return "▰".repeat(filled) + "▱".repeat(length - filled);
}

// Modals ------------------------------------------------------------------------------------------

const field = (label, description, component) => ({
  type: ComponentType.Label,
  label: truncate(label, 45),
  description: description ? truncate(description, 100) : undefined,
  component,
});

/** What can stand in a modal. Read the answers with `answers(interaction)`. */
export const ask = {
  text: ({ id, label, hint, value, placeholder, long = false, required = true, min, max }) =>
    field(label, hint, {
      type: ComponentType.TextInput,
      custom_id: id,
      style: long ? 2 : 1,
      value: String(value ?? "").slice(0, max ?? 4000) || undefined,
      placeholder: placeholder ? truncate(placeholder, 100) : undefined,
      required,
      min_length: min,
      max_length: max,
    }),
  /** One of 2 to 10 choices, all visible. */
  choice: ({ id, label, hint, options, required = true }) =>
    field(label, hint, {
      type: ComponentType.RadioGroup,
      custom_id: id,
      options: options.map(option).map(({ emoji: _emoji, ...rest }) => rest),
      required,
    }),
  /** Any of 1 to 10 choices. */
  checks: ({ id, label, hint, options, required = false }) =>
    field(label, hint, {
      type: ComponentType.CheckboxGroup,
      custom_id: id,
      options: options.map(option).map(({ emoji: _emoji, ...rest }) => rest),
      min_values: required ? 1 : 0,
      required,
    }),
  toggle: ({ id, label, hint, value = false }) =>
    field(label, hint, { type: ComponentType.Checkbox, custom_id: id, default: value }),
  select: ({ id, label, hint, options, placeholder, min = 1, max = 1, required = true }) =>
    field(label, hint, {
      type: ComponentType.StringSelect,
      custom_id: id,
      placeholder,
      options: options.slice(0, 25).map(option),
      min_values: required ? min : 0,
      max_values: Math.min(max, options.length, 25),
      required,
    }),
  pick: ({ label, hint, required = true, ...options }) =>
    field(label, hint, picker({ ...options, required, min: required ? 1 : 0 })),
  image: ({ id, label, hint, required = false }) =>
    field(label, hint, {
      type: ComponentType.FileUpload,
      custom_id: id,
      min_values: required ? 1 : 0,
      max_values: 1,
      file_types: ["image"],
      required,
    }),
  note: (...lines) => text(...lines),
};

export const modal = ({ id, title, fields }) => ({
  custom_id: id,
  title: truncate(title, 45),
  components: list(fields),
});

/**
 * The answers of a submitted modal by field ID: text and single choices as a string (or null),
 * checkboxes as a boolean, several choices as an array, uploads as attachments.
 */
export function answers(interaction) {
  const result = {};
  for (const [id, data] of interaction.fields.fields) {
    switch (data.type) {
      case ComponentType.TextInput:
        result[id] = data.value?.trim() || null;
        break;
      case ComponentType.Checkbox:
        result[id] = data.value === true;
        break;
      case ComponentType.CheckboxGroup:
        result[id] = [...(data.values ?? [])];
        break;
      case ComponentType.FileUpload:
        result[id] = data.attachments ? [...data.attachments.values()] : [];
        break;
      case ComponentType.RadioGroup:
        result[id] = data.value ?? null;
        break;
      default:
        result[id] = data.values?.length > 1 ? [...data.values] : (data.values?.[0] ?? null);
    }
  }
  return result;
}

// Answering ---------------------------------------------------------------------------------------

/** Answers an interaction whatever has happened to it so far. Private unless told otherwise. */
export async function respond(interaction, payload, { ephemeral = true } = {}) {
  if (interaction.deferred && !interaction.replied) return interaction.editReply(payload);
  const withVisibility = ephemeral
    ? { ...payload, flags: payload.flags | MessageFlags.Ephemeral }
    : payload;
  return interaction.replied
    ? interaction.followUp(withVisibility)
    : interaction.reply(withVisibility);
}

/** Shows new contents in the message whose button, list or modal this is. */
export async function refresh(interaction, payload) {
  if (interaction.deferred || interaction.replied) return interaction.editReply(payload);
  return interaction.update(payload);
}
