const { spawnSync } = require("node:child_process");

function readReleaseSourceState(rootDir, runGit = defaultRunGit) {
  const commitResult = runGit(["rev-parse", "HEAD"], rootDir);
  const statusResult = runGit(["status", "--porcelain", "--untracked-files=normal"], rootDir);
  const commit = commitResult.status === 0 ? String(commitResult.stdout || "").trim() : "";
  const dirty = statusResult.status !== 0 || Boolean(String(statusResult.stdout || "").trim());
  return {
    commit,
    dirty,
    gitAvailable: commitResult.status === 0 && statusResult.status === 0
  };
}

function assertCleanReleaseSource(state) {
  if (!state?.gitAvailable || !/^[a-f0-9]{40,64}$/i.test(String(state.commit || ""))) {
    const error = new Error("Public release packaging requires a readable Git checkout at a committed revision.");
    error.code = "RELEASE_SOURCE_UNVERIFIED";
    throw error;
  }
  if (state.dirty) {
    const error = new Error("Public release packaging requires a clean source tree. Commit or remove every tracked and untracked source change, then package again.");
    error.code = "RELEASE_SOURCE_DIRTY";
    throw error;
  }
  return state;
}

function assertReleaseSourceUnchanged(expected, actual) {
  assertCleanReleaseSource(actual);
  if (actual.commit !== expected?.commit) {
    const error = new Error("The Git revision changed while the public release package was being built.");
    error.code = "RELEASE_SOURCE_CHANGED";
    throw error;
  }
  return actual;
}

function defaultRunGit(args, cwd) {
  return spawnSync("git", args, { cwd, encoding: "utf8" });
}

module.exports = {
  assertCleanReleaseSource,
  assertReleaseSourceUnchanged,
  readReleaseSourceState
};
