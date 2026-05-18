import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import http from 'http';
import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';

const PORT = 3333;
const QUEUE_DIR  = path.join(os.homedir(), '.alfonso');
const QUEUE_FILE = path.join(QUEUE_DIR, 'queue.json');

// ── Sdílené úložiště na disku ──────────────────────────────────────────────

function ensureDir() {
  if (!fs.existsSync(QUEUE_DIR)) fs.mkdirSync(QUEUE_DIR, { recursive: true });
}

function readQueue() {
  ensureDir();
  try {
    return JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf-8'));
  } catch {
    return [];
  }
}

function writeQueue(list) {
  ensureDir();
  fs.writeFileSync(QUEUE_FILE, JSON.stringify(list, null, 2), 'utf-8');
}

function addAnnotation(ann) {
  const list = readQueue();
  list.push(ann);
  writeQueue(list);
}

function removeAnnotation(id) {
  const list = readQueue().filter(a => a.id !== id);
  writeQueue(list);
}

function clearQueue() {
  writeQueue([]);
}

// ── HTTP server (přijímá anotace z Chrome pluginu) ─────────────────────────

const httpServer = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'POST' && req.url === '/annotation') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        const ann = JSON.parse(body);
        ann.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        ann.timestamp = new Date().toISOString();
        if (ann.outerHTML && ann.outerHTML.length > 3000) {
          ann.outerHTML = ann.outerHTML.slice(0, 3000) + '…';
        }

        addAnnotation(ann);

        // macOS notifikace
        const safeText = ann.text.replace(/['‘’]/g, '').slice(0, 80);
        exec(`osascript -e 'display notification "${safeText}" with title "Alfonso ✏️" subtitle "Nová anotace — napiš mi něco"'`);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, id: ann.id }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  if (req.method === 'GET' && req.url === '/status') {
    const list = readQueue();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, pending: list.length }));
    return;
  }

  res.writeHead(404);
  res.end();
});

httpServer.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    process.stderr.write(`[Alfonso] Port ${PORT} obsazen (jiná instance). MCP tools jsou aktivní, sdílené úložiště: ${QUEUE_FILE}\n`);
  } else {
    process.stderr.write(`[Alfonso] HTTP chyba: ${err.message}\n`);
  }
});

httpServer.listen(PORT, '127.0.0.1', () => {
  process.stderr.write(`[Alfonso] HTTP server běží na http://127.0.0.1:${PORT} | fronta: ${QUEUE_FILE}\n`);
});

// ── MCP server ─────────────────────────────────────────────────────────────

const server = new Server(
  { name: 'alfonso', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'get_annotations',
      description:
        'Vrátí seznam čekajících vizuálních anotací z Alfonso pluginu v Chrome. ' +
        'Každá anotace obsahuje URL stránky, CSS selektor označeného prvku, ' +
        'HTML prvku a popis požadované změny od uživatele. ' +
        'Volej tuto funkci kdykoliv chceš zjistit co je potřeba upravit.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'resolve_annotation',
      description:
        'Označí anotaci jako vyřízenou a odstraní ji z fronty. ' +
        'Volej po každé úpravě souboru, aby uživatel věděl že je hotovo.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'ID anotace (z get_annotations)' },
        },
        required: ['id'],
      },
    },
    {
      name: 'resolve_all_annotations',
      description: 'Označí všechny anotace jako vyřízené. Volej když jsou všechny změny hotové.',
      inputSchema: { type: 'object', properties: {} },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === 'get_annotations') {
    const list = readQueue();
    if (!list.length) {
      return {
        content: [{ type: 'text', text: 'Žádné čekající anotace.' }],
      };
    }

    const text = list
      .map((a, i) => [
        `### Anotace ${i + 1}  (id: \`${a.id}\`)`,
        `**Stránka:** ${a.url}`,
        a.pageTitle ? `**Název stránky:** ${a.pageTitle}` : null,
        `**CSS selektor:** \`${a.selector}\``,
        `**Požadovaná změna:** ${a.text}`,
        `**HTML prvku:**`,
        '```html',
        a.outerHTML || '(nedostupné)',
        '```',
        `**Uloženo:** ${a.timestamp}`,
      ].filter(Boolean).join('\n'))
      .join('\n\n---\n\n');

    return { content: [{ type: 'text', text }] };
  }

  if (name === 'resolve_annotation') {
    removeAnnotation(args?.id);
    return { content: [{ type: 'text', text: `✓ Anotace \`${args?.id}\` vyřízena.` }] };
  }

  if (name === 'resolve_all_annotations') {
    const count = readQueue().length;
    clearQueue();
    return { content: [{ type: 'text', text: `✓ Všech ${count} anotací vyřízeno.` }] };
  }

  return { content: [{ type: 'text', text: `Neznámý nástroj: ${name}` }] };
});

const transport = new StdioServerTransport();
await server.connect(transport);
