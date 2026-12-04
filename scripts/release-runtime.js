#!/usr/bin/env node

const REQUIRED_NODE_MAJOR = 22;
const REQUIRED_NODE_RANGE = "22.x";

function releaseRuntimeStatus(version = process.version) {
  const received = typeof version === "string" ? version.trim() : "";
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(received);
  if (!match) {
    return {
      ok: false,
      received: received || "<invalid>",
      required: REQUIRED_NODE_RANGE,
      reason: "invalid_node_version"
    };
  }

  const major = Number(match[1]);
  return {
    ok: major === REQUIRED_NODE_MAJOR,
    received,
    required: REQUIRED_NODE_RANGE,
    reason: major === REQUIRED_NODE_MAJOR ? "" : "unsupported_node_major"
  };
}

function assertReleaseRuntime(version = process.version, context = "Public release") {
  const status = releaseRuntimeStatus(version);
  if (!status.ok) {
    const error = new Error(
      `${context} requires Node ${status.required}; received ${status.received}. ` +
      "Switch to Node 22 before running any public release command."
    );
    error.code = "UNSUPPORTED_RELEASE_RUNTIME";
    error.details = status;
    throw error;
  }
  return status;
}

if (require.main === module) {
  try {
    const status = assertReleaseRuntime(process.version, "Public release preflight");
    console.log(`Public release runtime check passed: Node ${status.received} satisfies ${status.required}.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  REQUIRED_NODE_MAJOR,
  REQUIRED_NODE_RANGE,
  releaseRuntimeStatus,
  assertReleaseRuntime
};
