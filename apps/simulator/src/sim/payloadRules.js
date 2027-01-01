/** Discord's rules for messages and dialogs, so that a mistake shows here and not in a server. */
import { ButtonStyle as Style, ComponentType as Type, MessageFlags } from "discord.js";

const SELECTS = [
  Type.StringSelect,
  Type.UserSelect,
  Type.RoleSelect,
  Type.MentionableSelect,
  Type.ChannelSelect,
];
const IN_CONTAINER = [
  Type.ActionRow,
  Type.TextDisplay,
  Type.Section,
  Type.MediaGallery,
  Type.Separator,
  Type.File,
  Type.Collapsible,
];
const IN_COLLAPSIBLE = IN_CONTAINER.filter((type) => type !== Type.Collapsible);
const IN_LABEL = [
  ...SELECTS,
  Type.TextInput,
  Type.FileUpload,
  Type.RadioGroup,
  Type.CheckboxGroup,
  Type.Checkbox,
  Type.ColorPicker,
];

class Checker {
  constructor() {
    this.problems = [];
    this.ids = new Set();
    this.count = 0;
    this.characters = 0;
  }

  expect(condition, path, message) {
    if (!condition) this.problems.push(`${path}: ${message}`);
  }

  length(value, path, min, max) {
    const size = value === undefined || value === null ? 0 : String(value).length;
    this.expect(size >= min && size <= max, path, `has ${size} characters, allowed ${min}-${max}`);
  }

  amount(list, path, min, max) {
    const size = Array.isArray(list) ? list.length : -1;
    this.expect(size >= min && size <= max, path, `has ${size} entries, allowed ${min}-${max}`);
    return Array.isArray(list) ? list : [];
  }

  customId(value, path) {
    this.length(value, `${path}.custom_id`, 1, 100);
    this.expect(!this.ids.has(value), path, `custom_id "${value}" is used twice`);
    this.ids.add(value);
  }

  url(value, path) {
    this.expect(
      typeof value === "string" && (URL.canParse(value) || value.startsWith("attachment://")),
      path,
      `"${value}" isn't a URL`,
    );
  }

  emoji(value, path) {
    if (value === undefined || value === null) return;
    const isCustom = /^\d{17,20}$/.test(value.id ?? "") && /^\w{2,32}$/.test(value.name ?? "");
    const isUnicode = !value.id && /\p{Extended_Pictographic}/u.test(value.name ?? "");
    this.expect(isCustom || isUnicode, path, `${JSON.stringify(value)} isn't an emoji`);
  }

  options(list, path, min, max, single) {
    const values = new Set();
    let selected = 0;
    this.amount(list, path, min, max).forEach((option, index) => {
      const at = `${path}[${index}]`;
      this.length(option.label, `${at}.label`, 1, 100);
      this.length(option.value, `${at}.value`, 1, 100);
      this.length(option.description, `${at}.description`, 0, 100);
      this.emoji(option.emoji, at);
      this.expect(!values.has(option.value), at, `value "${option.value}" is used twice`);
      values.add(option.value);
      if (option.default) selected += 1;
    });
    if (single) this.expect(selected <= 1, path, "more than one default");
  }

  component(item, path, allowed) {
    this.count += 1;
    if (!item || typeof item !== "object") {
      this.problems.push(`${path}: isn't a component`);
      return;
    }
    // The enum also has an old name for this number.
    const name = item.type === Type.StringSelect ? "StringSelect" : Type[item.type];
    this.expect(!allowed || allowed.includes(item.type), path, `${name} isn't allowed here`);
    this[name]?.(item, `${path}.${name}`);
    this.expect(typeof this[name] === "function", path, `unknown component ${name}`);
  }

  children(list, path, min, max, allowed) {
    this.amount(list, path, min, max).forEach((item, index) =>
      this.component(item, `${path}[${index}]`, allowed),
    );
  }

  Container(item, path) {
    this.children(item.components, path, 1, 40, IN_CONTAINER);
    const color = item.accent_color;
    this.expect(
      color === undefined || color === null || (Number.isInteger(color) && color <= 0xffffff),
      path,
      `accent_color ${color} isn't a number`,
    );
  }

  Collapsible(item, path) {
    this.amount(item.items, path, 1, 10).forEach((part, index) => {
      const at = `${path}[${index}]`;
      this.length(part.label, `${at}.label`, 1, 100);
      this.length(part.description, `${at}.description`, 0, 100);
      this.children(part.components, at, 1, 40, IN_COLLAPSIBLE);
    });
  }

  TextDisplay(item, path) {
    this.length(item.content, path, 1, 4000);
    this.characters += item.content?.length ?? 0;
  }

  Section(item, path) {
    this.children(item.components, path, 1, 3, [Type.TextDisplay]);
    this.component(item.accessory, `${path}.accessory`, [
      Type.Button,
      Type.Thumbnail,
      Type.OverflowMenu,
    ]);
  }

  Thumbnail(item, path) {
    this.url(item.media?.url, path);
    this.length(item.description, `${path}.description`, 0, 1024);
    this.expect(Boolean(item.description), path, "has no description for screen readers");
  }

  MediaGallery(item, path) {
    this.amount(item.items, path, 1, 10).forEach((entry, index) =>
      this.url(entry.media?.url, `${path}[${index}]`),
    );
  }

  Separator(item, path) {
    this.expect([undefined, 1, 2].includes(item.spacing), path, "spacing must be 1 or 2");
  }

  File(item, path) {
    this.expect(item.file?.url?.startsWith("attachment://"), path, "must be an attachment");
  }

  ActionRow(item, path) {
    const list = this.amount(item.components, path, 1, 5);
    const hasSelect = list.some((entry) => SELECTS.includes(entry?.type));
    this.expect(!hasSelect || list.length === 1, path, "a select needs a row of its own");
    list.forEach((entry, index) =>
      this.component(entry, `${path}[${index}]`, [Type.Button, Type.OverflowMenu, ...SELECTS]),
    );
  }

  Button(item, path) {
    this.expect(item.style >= 1 && item.style <= 6, path, `style ${item.style} doesn't exist`);
    this.length(item.label, `${path}.label`, 0, 80);
    this.expect(Boolean(item.label || item.emoji), path, "needs a label or an emoji");
    this.emoji(item.emoji, path);
    if (item.style === Style.Link) {
      this.url(item.url, path);
      this.length(item.url, `${path}.url`, 1, 512);
      this.expect(!item.custom_id, path, "a link has no custom_id");
    } else {
      this.customId(item.custom_id, path);
    }
  }

  OverflowMenu(item, path) {
    let total = 0;
    this.amount(item.groups, path, 1, 8).forEach((group, index) => {
      const at = `${path}[${index}]`;
      this.length(group.label, `${at}.label`, 0, 80);
      total += group.components?.length ?? 0;
      this.children(group.components, at, 1, 8, [Type.MenuActionItem]);
    });
    this.expect(total <= 8, path, `has ${total} items, allowed 8`);
  }

  MenuActionItem(item, path) {
    this.length(item.label, `${path}.label`, 1, 80);
    this.length(item.description, `${path}.description`, 0, 100);
    this.emoji(item.emoji, path);
    if (item.style === 3) this.url(item.url, path);
    else this.customId(item.custom_id, path);
  }

  StringSelect(item, path) {
    this.customId(item.custom_id, path);
    this.options(item.options, path, 1, 25);
    this._range(item, path, item.options?.length ?? 0);
  }

  UserSelect(item, path) {
    this.customId(item.custom_id, path);
    this._range(item, path, 25);
  }
  RoleSelect = this.UserSelect;
  ChannelSelect = this.UserSelect;
  MentionableSelect = this.UserSelect;

  _range(item, path, available) {
    const { min_values: min = 1, max_values: max = 1 } = item;
    this.length(item.placeholder, `${path}.placeholder`, 0, 150);
    this.expect(min >= 0 && max <= Math.min(25, available) && min <= max, path, `${min}-${max}`);
  }

  // Only in dialogs.

  Label(item, path) {
    this.length(item.label, `${path}.label`, 1, 45);
    this.length(item.description, `${path}.description`, 0, 100);
    this.component(item.component, path, IN_LABEL);
    this.expect(!item.component?.disabled, path, "a dialog can't have disabled fields");
  }

  TextInput(item, path) {
    this.customId(item.custom_id, path);
    this.expect([1, 2].includes(item.style), path, "style must be 1 or 2");
    this.length(item.value, `${path}.value`, 0, item.max_length ?? 4000);
    this.length(item.placeholder, `${path}.placeholder`, 0, 100);
  }

  FileUpload(item, path) {
    this.customId(item.custom_id, path);
  }

  RadioGroup(item, path) {
    this.customId(item.custom_id, path);
    this.options(item.options, path, 2, 10, true);
  }

  CheckboxGroup(item, path) {
    this.customId(item.custom_id, path);
    this.options(item.options, path, 1, 10);
  }

  Checkbox(item, path) {
    this.customId(item.custom_id, path);
    this.expect(item.required === undefined, path, "can't be required");
  }

  ColorPicker(item, path) {
    this.customId(item.custom_id, path);
  }
}

const TOP = [Type.Container, ...IN_CONTAINER];

/** @returns {string[]} what Discord would refuse */
export function checkMessage(payload) {
  const checker = new Checker();
  checker.expect(Boolean(payload.flags & MessageFlags.IsComponentsV2), "message", "isn't V2");
  checker.expect(!payload.content && !payload.embeds?.length, "message", "V2 has no content");
  checker.expect(
    Array.isArray(payload.allowedMentions?.parse) && !payload.allowedMentions.parse.length,
    "message",
    "could notify people",
  );
  checker.children(payload.components, "message", 1, 40, TOP);
  checker.expect(checker.count <= 40, "message", `has ${checker.count} components, allowed 40`);
  checker.expect(
    checker.characters <= 4000,
    "message",
    `has ${checker.characters} characters, allowed 4000`,
  );
  return checker.problems;
}

/** @returns {string[]} what Discord would refuse */
export function checkModal(modal) {
  const checker = new Checker();
  checker.length(modal.custom_id, "modal.custom_id", 1, 100);
  checker.length(modal.title, "modal.title", 1, 45);
  checker.children(modal.components, "modal", 1, 5, [Type.Label, Type.TextDisplay]);
  return checker.problems;
}
