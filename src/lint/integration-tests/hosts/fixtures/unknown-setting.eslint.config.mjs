import valof from "../../../eslint-plugin/index.ts";

export default [
  {
    files: ["**/*.js"],
    plugins: { valof },
    rules: { "valof/no-unused-member": "warn" },
    settings: { valof: { "no-data-type-outside-valof": { classes: true } } },
  },
];
