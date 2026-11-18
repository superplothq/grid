module.exports = {
  root: false,
  extends: ["../../.eslintrc.js"],
  rules: {
    semi: ["error", "always"],
    "object-curly-spacing": ["warn", "always"],
  },
  ignorePatterns: ["dist/**", "examples/dist/**"],
  overrides: [
    {
      files: ["**/*.test.ts"],
      env: {
        mocha: true,
      },
    },
  ],
};
