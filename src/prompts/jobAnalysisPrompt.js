(typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : globalThis)).RoleSiftPrompt = {
  build() {
    throw new Error("RoleSift scan prompts are constructed server-side only.");
  }
};
