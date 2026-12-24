// Retell carries the call's audio: it hears the operator, handles turn-taking and interruptions,
// and speaks Urdu in a natural voice. It never decides what is said: for every turn it asks this
// server over a WebSocket (its "custom LLM" mode), and our agent and safety gate write the words.
// Docs: https://docs.retellai.com/api-references/llm-websocket
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { problem } from './log.js';

const { env } = process;
const API = 'https://api.retellai.com';
const AGENT_FILE = new URL('./.retell-agent', import.meta.url); // the agent's id, kept between runs (git-ignored)

// The address Retell connects to has a secret in it: whoever connects there can answer the call and hear it.
const SOCKET_PATH = `/llm-websocket/${env.RETELL_SOCKET_SECRET || randomBytes(24).toString('hex')}`;

export const retellReady = () => Boolean(env.RETELL_API_KEY && env.RETELL_PUBLIC_KEY);

// The agent's voice and ears. Urdu needs ElevenLabs v3 (or OpenAI / Fish Audio) to speak it, and
// Azure, Soniox or AssemblyAI to hear it; "accurate" lets Retell pick the best of those.
// Change the voice here or in the Retell dashboard (Agents → Bin Bole).
const AGENT = {
  agent_name: 'Bin Bole',
  voice_id: env.RETELL_VOICE || '11labs-Samad',
  voice_model: env.RETELL_VOICE_MODEL || 'eleven_v3',
  language: 'ur-IN', // Retell's only Urdu code; the voice and words are Pakistani Urdu
  stt_mode: 'accurate',
  responsiveness: 1,
  interruption_sensitivity: 0.8,
  enable_backchannel: false,
  // Billed per minute: a call left open would otherwise run up to 1 hour (Retell's default).
  end_call_after_silence_ms: 15_000, // nobody speaks for 15 s after the agent (Retell allows 10 s at least)
  max_call_duration_ms: 10 * 60_000, // longer than any demo call
};

async function api(method, path, body) {
  const r = await fetch(API + path, {
    method,
    headers: { authorization: `Bearer ${env.RETELL_API_KEY}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(`retell ${path} ${r.status}: ${data.message ?? JSON.stringify(data)}`);
  return data;
}

// A free Cloudflare tunnel gives this laptop a public https address, so Retell can reach us.
// ponytail: a new random address every start; a named tunnel or a hosted server keeps one address.
function openTunnel(port) {
  return new Promise((resolve, reject) => {
    const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`]);
    const stop = () => tunnel.kill();
    process.on('exit', stop);
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit());
    const timer = setTimeout(() => reject(Error('the tunnel did not open in 30 s')), 30000);
    tunnel.on('error', (e) => reject(Error(`cloudflared: ${e.message} (brew install cloudflared)`)));
    tunnel.stderr.on('data', (chunk) => {
      // Not api.trycloudflare.com: cloudflared names its own service there when it is slow to start.
      const url = String(chunk).match(/https:\/\/(?!api\.)[\w-]+\.trycloudflare\.com/)?.[0];
      if (url) (clearTimeout(timer), resolve(url));
    });
  });
}

// Make the agent the first time, then only point it at this run's address.
// On a host with its own https address (PUBLIC_HOST, or Render's / Railway's / Azure's own variable) no tunnel is needed.
const publicHost = () =>
  env.PUBLIC_HOST || env.RENDER_EXTERNAL_HOSTNAME || env.RAILWAY_PUBLIC_DOMAIN || env.WEBSITE_HOSTNAME; // the last is Azure's

export async function setupRetell(port) {
  const host = publicHost() || (await openTunnel(port)).replace('https://', '');
  const response_engine = { type: 'custom-llm', llm_websocket_url: `wss://${host}${SOCKET_PATH}` };
  // A host forgets files on every deploy: RETELL_AGENT_ID keeps one agent instead of making a new one each time.
  let agentId = env.RETELL_AGENT_ID || (await readFile(AGENT_FILE, 'utf8').catch(() => '')).trim();
  if (agentId) {
    await api('PATCH', `/update-agent/${agentId}`, { ...AGENT, response_engine });
  } else {
    agentId = (await api('POST', '/create-agent', { ...AGENT, response_engine })).agent_id;
    await writeFile(AGENT_FILE, agentId);
  }
  // A cold tunnel can take a few seconds before it carries traffic.
  return { agentId, host };
}

// One Retell call at a time, like the rest of the demo.
// handlers: onOpen(line), onTurn(text, line), onClose(). line.respond(id, text) answers a turn;
// line.interrupt(text) makes the agent speak at once, cutting in on whoever is talking.
export function attachRetell(server, handlers) {
  const sockets = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    if (!req.url.startsWith(`${SOCKET_PATH}/`)) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, (ws) => connect(ws));
  });

  function connect(ws) {
    const sendJson = (data) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(data));
    let interruptId = 0;
    const line = {
      respond: (response_id, content) =>
        sendJson({ response_type: 'response', response_id, content, content_complete: true }),
      interrupt: (content) =>
        sendJson({ response_type: 'agent_interrupt', interrupt_id: ++interruptId, content, content_complete: true }),
    };
    sendJson({ response_type: 'config', config: { auto_reconnect: true, call_details: false } });
    // Anyone can open this address, so nothing that arrives may stop the server.
    ws.on('error', (e) => console.error('retell socket:', problem(e)));
    ws.on('message', (raw) => {
      let event;
      try {
        event = JSON.parse(raw);
      } catch {
        return;
      }
      if (event?.interaction_type === 'ping_pong') sendJson({ response_type: 'ping_pong', timestamp: event.timestamp });
      else if (event?.interaction_type === 'reminder_required')
        line.respond(event.response_id, ''); // stay quiet
      else if (event?.interaction_type === 'response_required') {
        const lines = Array.isArray(event.transcript) ? event.transcript : [];
        const said = String(lines.findLast((u) => u?.role === 'user')?.content ?? '').trim();
        handlers.onTurn(said, line, event.response_id);
      }
    });
    ws.on('close', () => handlers.onClose(line));
    handlers.onOpen(line);
  }
}
