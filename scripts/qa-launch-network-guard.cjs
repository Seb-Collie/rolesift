'use strict';
// Accidental-egress guard for trusted local tests, not a hostile-code sandbox.
// Child Node processes inherit this file through NODE_OPTIONS in qa-launch-run.
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');
const tls = require('node:tls');
const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1']);
const normalizedHost = host => String(host || 'localhost').toLowerCase().replace(/^\[|\]$/g, '');
function assertLocal(host) {
  if (LOOPBACK.has(normalizedHost(host))) return;
  const error = new Error('QA_NETWORK_BLOCKED: tests may contact loopback only');
  error.code = 'QA_NETWORK_BLOCKED';
  throw error;
}
function assertSocket(args) {
  if (Array.isArray(args[0])) return assertSocket(args[0]);
  const first = args[0];
  if (first && typeof first === 'object') {
    if (first.path) return; // Local Unix-domain socket / named pipe.
    assertLocal(first.host || first.hostname);
  } else if (typeof first === 'number' || /^\d+$/.test(String(first))) {
    assertLocal(typeof args[1] === 'string' ? args[1] : 'localhost');
  } // A non-numeric string is a local IPC path, never a TCP hostname.
}
const originalSocketConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  assertSocket(args);
  return originalSocketConnect.apply(this, args);
};
const originalTlsConnect = tls.connect;
tls.connect = function (...args) {
  assertSocket(args);
  return originalTlsConnect.apply(this, args);
};
function assertRequest(args) {
  for (const arg of args.slice(0, 2)) {
    if (typeof arg === 'string' || arg instanceof URL) {
      assertLocal(new URL(arg).hostname);
    } else if (arg && typeof arg === 'object' && !arg.socketPath) {
      assertLocal(arg.hostname || arg.host);
    }
  }
}
for (const client of [http, https]) {
  for (const method of ['request', 'get']) {
    const original = client[method];
    client[method] = function (...args) {
      assertRequest(args);
      return original.apply(this, args);
    };
  }
}
const originalFetch = globalThis.fetch;
if (originalFetch) globalThis.fetch = function (input, init) {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.protocol !== 'data:') assertLocal(url.hostname);
  return originalFetch.call(this, input, init);
};
module.exports = { assertLocal };
