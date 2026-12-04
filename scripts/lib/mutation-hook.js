"use strict";

const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const target = path.resolve(String(process.env.ROLESIFT_MUTATION_TARGET || ""));
const from = decode(process.env.ROLESIFT_MUTATION_FROM);
const to = decode(process.env.ROLESIFT_MUTATION_TO);
const originalLoader = Module._extensions[".js"];

Module._extensions[".js"] = function loadMutated(module, filename) {
  if (path.resolve(filename) !== target) return originalLoader(module, filename);
  const source = fs.readFileSync(filename, "utf8");
  const occurrences = source.split(from).length - 1;
  if (occurrences !== 1) throw new Error(`Mutation source occurrence mismatch for ${filename}: ${occurrences}`);
  module._compile(source.replace(from, to), filename);
};

function decode(value) {
  return Buffer.from(String(value || ""), "base64").toString("utf8");
}
