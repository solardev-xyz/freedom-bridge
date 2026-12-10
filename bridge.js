/**
 * Freedom wallet bridge page.
 *
 * The other half of freedom's dual-purpose connection QR: phones without
 * an openlv-native wallet land here (inside a wallet app's in-app
 * browser). The page joins the openlv session encoded in the URL
 * fragment (client/wallet role) and forwards the browser's JSON-RPC
 * requests to this browser's injected `window.ethereum` provider — the
 * wallet app still shows its own confirmation UI for every request.
 *
 * Static and self-contained: no backend, no analytics, no external
 * requests beyond the signaling relay named in the code (ciphertext
 * only) and WebRTC. The session secret lives in `location.hash`, which
 * browsers do not send to the web server.
 */

import { createSession, decodeConnectionURL, SessionStatus, webrtc } from './openlv.esm.js';

// Only the wallet methods freedom actually tunnels; everything else is
// refused so a malicious QR cannot turn this page into a generic proxy.
const ALLOWED_METHODS = new Set([
  'eth_requestAccounts',
  'eth_accounts',
  'eth_chainId',
  'personal_sign',
  'eth_signTypedData_v4',
  'eth_sendTransaction',
  // Freedom switches the wallet onto the tx's chain before sending —
  // in-app wallet sessions default to mainnet otherwise.
  'wallet_switchEthereumChain',
  'wallet_addEthereumChain',
]);

// The requests that finish what Freedom asked for, and what the page says
// once Freedom has the answer. The chain switch and the chain id only lead
// up to one of them.
const FINISHED = new Map([
  ['eth_requestAccounts', 'Connected'],
  ['eth_accounts', 'Connected'],
  ['personal_sign', 'Signed'],
  ['eth_signTypedData_v4', 'Signed'],
  ['eth_sendTransaction', 'Sent'],
]);

// Freedom ends the session once it has the answer it asked for: each
// request runs in a session of its own. So the session ending after the
// wallet approved such a request is the normal end, not a failure.
// `finished` is that request's method, cleared by any later request.
let finished = null;
let wasConnected = false;

const el = (id) => document.getElementById(id);

function setStatus(text, state) {
  el('status-text').textContent = text;
  const spinner = el('status-spinner');
  spinner.classList.toggle('done', state === 'done');
  spinner.classList.toggle('failed', state === 'failed');
}

function fatal(message) {
  el('flow').classList.add('hidden');
  el('no-wallet').classList.add('hidden');
  const box = el('fatal');
  box.textContent = message;
  box.classList.remove('hidden');
}

function logRequest(method, outcome) {
  const item = document.createElement('li');
  item.textContent = `${method} — ${outcome}`;
  el('request-log').appendChild(item);
}

// Signing methods need the page to be a connected dapp first. Freedom's
// signing jobs never send eth_requestAccounts themselves (the account
// was captured in an earlier connect session), and strict wallets —
// freedom mobile's own browser included — reject signing from an origin
// that never connected. Lenient wallets treat the extra connect as a
// no-op.
const NEEDS_CONNECTION = new Set(['personal_sign', 'eth_signTypedData_v4', 'eth_sendTransaction']);
let walletConnected = false;

async function ensureConnected() {
  if (walletConnected) return;
  setStatus('Connect your wallet to continue…', null);
  await window.ethereum.request({ method: 'eth_requestAccounts' });
  walletConnected = true;
}

async function handleRequest(payload) {
  const { method, params } = payload || {};
  if (!ALLOWED_METHODS.has(method)) {
    logRequest(method || '(unknown)', 'refused');
    return { error: { code: -32601, message: 'Method not supported by this bridge' } };
  }

  finished = null;
  setStatus(`Confirm in your wallet: ${method}`, null);
  try {
    if (NEEDS_CONNECTION.has(method)) {
      await ensureConnected();
    }
    const result = await window.ethereum.request({ method, params });
    if (method === 'eth_requestAccounts') {
      walletConnected = true;
    }
    logRequest(method, 'approved');
    if (FINISHED.has(method)) finished = method;
    return { result };
  } catch (err) {
    logRequest(method, 'rejected');
    return { error: { code: typeof err?.code === 'number' ? err.code : -32603, message: err?.message || 'Request failed' } };
  } finally {
    setStatus('Waiting for the next request…', 'done');
  }
}

/**
 * What the page says once the session has ended: done, after the wallet
 * approved what Freedom asked for; otherwise how to try again.
 */
function endedStatus() {
  if (finished) {
    return [`${FINISHED.get(finished)}. You can go back to Freedom on your computer.`, 'done'];
  }
  if (wasConnected) {
    return ['Freedom closed the connection. To try again, scan a new QR code in Freedom.', 'failed'];
  }
  return ["Couldn't connect to Freedom. Scan a new QR code in Freedom to try again.", 'failed'];
}

async function main() {
  const uri = decodeURIComponent(location.hash.slice(1));
  if (!uri.startsWith('openlv://')) {
    fatal('This page needs a connection code — scan the QR code in Freedom browser again.');
    return;
  }

  // freedom mobile claims the session natively (skipping this page and
  // window.ethereum entirely). Custom scheme, so it works before the
  // universal-link claim on this origin is deployed; on phones without
  // the app the tap is a no-op.
  el('open-in-freedom-link').href = `freedom://openlv#${encodeURIComponent(uri)}`;
  el('open-in-freedom').classList.remove('hidden');

  if (!window.ethereum) {
    el('no-wallet').classList.remove('hidden');
    el('copy-link').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        el('copy-link').textContent = 'Copied!';
      } catch {
        el('copy-link').textContent = 'Copy failed — use the share menu';
      }
    });
    return;
  }

  el('flow').classList.remove('hidden');

  let params;
  try {
    params = decodeConnectionURL(uri);
  } catch {
    fatal('This connection code is invalid. Generate a new QR code in Freedom browser.');
    return;
  }
  // Freedom only mints `p=mqtt` codes, and the vendored bundle carries
  // only the mqtt signaling backend (gundb and ntfy are stubbed out).
  if (params.p !== 'mqtt') {
    fatal(`Unsupported signaling protocol "${params.p}".`);
    return;
  }

  try {
    setStatus('Connecting to Freedom browser…', null);
    // Since openlv 0.2.0 the signaling layer is not passed in:
    // createSession loads the backend named by the code's `p` itself.
    const session = await createSession(params, [webrtc()], handleRequest);

    // Status is an observable since 0.2.0 (it replaced the emitter's
    // `state_change` event; subscribe replays the current value). The
    // values are the same strings: 'disconnected' is the terminal state
    // for a signaling error, no common transport, the SDK's own link
    // deadline, or close().
    session.status.subscribe((status) => {
      if (status === SessionStatus.CONNECTED) {
        wasConnected = true;
        setStatus('Connected — approve requests in your wallet.', 'done');
      } else if (status === SessionStatus.DISCONNECTED) {
        const reason = session.error.get();
        if (reason) console.warn('[Bridge] session disconnected:', reason);
        setStatus(...endedStatus());
      }
    });

    await session.connect();
    window.addEventListener('pagehide', () => session.close());
  } catch (err) {
    console.error('[Bridge] connection failed:', err);
    fatal(`Connection failed: ${err.message}. Generate a new QR code and try again.`);
  }
}

main();
