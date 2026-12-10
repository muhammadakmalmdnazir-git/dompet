// Jest configuration. Plain .js (not .ts) so Jest can read it without extra tools.
/** @type {import('jest').Config} */
export default {
  testEnvironment: "node",
  roots: ["<rootDir>/tests"],
  testMatch: ["**/*.test.ts"],

  // Our code is ES modules ("type": "module") written in TypeScript.
  // @swc/jest compiles each .ts file on the fly (ts-jest doesn't support TypeScript 7).
  extensionsToTreatAsEsm: [".ts"],
  transform: {
    "^.+\\.ts$": [
      "@swc/jest",
      { jsc: { parser: { syntax: "typescript" }, target: "es2022" }, module: { type: "es6" } },
    ],
  },
  // We write imports as "./foo.js" (Node ESM rule) but the file on disk is foo.ts.
  // Strip the ".js" so Jest's resolver finds the .ts file.
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" },

  globalSetup: "<rootDir>/tests/global-setup.ts", // once, before all tests: migrate the test DB
  setupFiles: ["<rootDir>/tests/setup-env.ts"], // before EACH test file: point the app at the test DB

  // All test files share ONE test database, so run them one file at a time.
  maxWorkers: 1,
  testTimeout: 30_000,
};
