import { ask, modal } from "@umc/core/ui/kit.js";

const ACCESS = ["everyone", "admin", "owner", "system"];

/**
 * Every button, menu and dialog of the controller has a name such as "sub.view", and its ID in
 * Discord is that name with a target and arguments: "sub.view:sub-abc:2".
 *
 * An action says who may use it (`access`) and what its target is (`on`). The router checks both
 * before the action runs, so an action can't forget it. It either has `run`, or `form` with
 * `submit` for a dialog.
 *
 * @typedef {{
 *   access: "everyone" | "admin" | "owner" | "system",
 *   on?: "subscription" | "bot",
 *   run?: (request: import("./Request.js").Request, target: any, ...args: string[]) => Promise<void>,
 *   form?: (request: import("./Request.js").Request, target: any, ...args: string[]) => object,
 *   submit?: (request: import("./Request.js").Request, target: any, answers: object, ...args: string[]) => Promise<void>
 * }} Action
 */
export class Router {
  constructor() {
    /** @type {Map<string, Action>} */
    this.actions = new Map();
  }

  /** @param {Record<string, Action>} actions */
  add(actions) {
    for (const [name, action] of Object.entries(actions)) {
      if (this.actions.has(name)) throw new Error(`Two actions are called ${name}`);
      if (!ACCESS.includes(action.access)) throw new Error(`${name} doesn't say who may use it`);
      if (["admin", "owner"].includes(action.access) && !action.on) {
        throw new Error(`${name} doesn't say what it belongs to`);
      }
      this.actions.set(name, action);
    }
  }

  /** @returns {Promise<boolean>} false for an ID that nobody knows */
  async handle(request) {
    const { customId } = request.interaction;
    const [name, ...args] = customId.split(":");
    const action = this.actions.get(name);
    if (!action) return false;
    const target = this._target(request, action, args);
    if (request.isSubmit && action.submit) {
      await action.submit(request, target, request.answers, ...args);
    } else if (action.form) {
      const { title, fields } = await action.form(request, target, ...args);
      // After a choice from a menu the target isn't in the ID yet.
      const id = customId.includes(":") || !action.on ? customId : `${name}:${idOf(target)}`;
      await request.interaction.showModal(modal({ id, title, fields }));
    } else {
      await action.run(request, target, ...args);
    }
    return true;
  }

  /** Takes the target from the ID, or from the menu when the ID has none. */
  _target(request, action, args) {
    const { access } = request.core;
    if (action.access === "system") access.requireSystem(request.userId);
    if (!action.on) return null;
    const id = args.shift() ?? request.values[0];
    const level = action.access === "everyone" ? "admin" : action.access;
    if (action.on === "subscription") {
      return access.require(request.userId, level, { subscriptionId: id });
    }
    access.require(request.userId, level, { botId: id });
    return request.core.bots.get(id);
  }
}

const idOf = (target) => target.botId ?? target.id;

/**
 * An action that asks before it runs. A dialog can't be sent by a slip of the finger, and the
 * checkbox says what will happen.
 * @param {Omit<Action, "form" | "submit"> & { title: string, question: string, confirm: string, back: Function }} options
 * @returns {Action}
 */
export const confirmed = ({ title, question, confirm, back, run, ...action }) => ({
  ...action,
  form: () => ({
    title,
    fields: [ask.note(question), ask.toggle({ id: "sure", label: confirm })],
  }),
  submit: (request, target, { sure }, ...args) =>
    sure
      ? run(request, target, ...args)
      : back(request, target, ["info", "Nothing was changed", "The box wasn't ticked."], ...args),
});
