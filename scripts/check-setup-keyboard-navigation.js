#!/usr/bin/env node

const assert = require("node:assert/strict");
const SetupNavigation = require("../site/setup-navigation");

function fakeTarget(name) {
  const attributes = new Map();
  return {
    name,
    focused: false,
    focusOptions: null,
    focus(options) { this.focused = true; this.focusOptions = options; },
    hasAttribute(key) { return attributes.has(key); },
    setAttribute(key, value) { attributes.set(key, value); },
    getAttribute(key) { return attributes.get(key) || null; }
  };
}

function fakePanel({ control = null, fallback = null, hidden = false } = {}) {
  return {
    hidden,
    querySelector(selector) {
      return selector.startsWith("input") ? control : fallback;
    }
  };
}

const order = [];
const state = { step: 1 };
const invalidControl = fakeTarget("cv-extract");
SetupNavigation.navigateToInvalidStep(
  state,
  2,
  (nextState) => order.push(`render:${nextState.step}`),
  (step, message, control) => order.push(`error:${step}:${message}:${control.name}`),
  { message: "Upload a CV", control: invalidControl }
);
assert.equal(state.step, 2);
assert.deepEqual(order, ["render:2", "error:2:Upload a CV:cv-extract"], "the invalid step must render before its error is announced or focused");

const input = fakeTarget("first-input");
const heading = fakeTarget("completion-heading");
assert.equal(SetupNavigation.focusActiveStep(fakePanel({ control: input, fallback: heading })), input);
assert.equal(input.focused, true);
assert.deepEqual(input.focusOptions, { preventScroll: true });
assert.equal(heading.focused, false);

assert.equal(SetupNavigation.focusActiveStep(fakePanel({ fallback: heading })), heading);
assert.equal(heading.focused, true);
assert.equal(heading.getAttribute("tabindex"), "-1", "a non-interactive completion heading must become programmatically focusable");

const hiddenHeading = fakeTarget("hidden-heading");
assert.equal(SetupNavigation.focusActiveStep(fakePanel({ fallback: hiddenHeading, hidden: true })), null);
assert.equal(hiddenHeading.focused, false);

console.log("PASS setup invalid-step navigation and completion focus behavior");
