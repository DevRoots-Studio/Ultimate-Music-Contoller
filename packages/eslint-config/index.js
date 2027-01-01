import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

const unusedVars = [
  "error",
  { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
];
const ignores = { ignores: ["dist/**", "hosted/**", ".astro/**", "node_modules/**", "types/**"] };

/** The bot, the player and everything else that runs in Node as plain JavaScript. */
export const node = [
  ignores,
  js.configs.recommended,
  {
    languageOptions: { globals: globals.node, ecmaVersion: 2025, sourceType: "module" },
    rules: {
      "no-unused-vars": unusedVars,
      "no-empty": ["error", { allowEmptyCatch: false }],
      eqeqeq: ["error", "always", { null: "ignore" }],
      "prefer-const": "error",
    },
  },
];

/** TypeScript: the API, and the web apps when `browser` is set. */
export function typescript({ browser = false } = {}) {
  return tseslint.config(
    ignores,
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      languageOptions: { globals: browser ? globals.browser : globals.node },
      rules: {
        "@typescript-eslint/no-unused-vars": unusedVars,
        // Prettier puts the semicolons, so a line can't join the next one by accident.
        "no-unexpected-multiline": "off",
      },
    },
    ...(browser ? [reactHooks.configs.flat.recommended] : []),
  );
}
