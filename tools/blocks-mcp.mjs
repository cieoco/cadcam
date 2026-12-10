#!/usr/bin/env node
/**
 * Zero-dependency local stdio MCP server for 機構積木 (cadcam / blocks).
 * Exposes high-level 8 mm standard-block authoring, 3D assembly mating,
 * recipe execution, and full check_work diagnostics over JSON-RPC 2.0 stdio.
 *
 * Usage:
 *   node tools/blocks-mcp.mjs
 */
import { createInterface } from 'node:readline';
import { APP_VERSION } from '../js/version.js';
import { TOOL_HANDLERS } from './blocks-agent-api.mjs';

const PROTOCOL_VERSION = '2024-11-05';

export const MCP_TOOLS = [
  {
    name: 'create_work',
    description: 'Create a new blank 8 mm standard-block project session (blocks v1).',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name (Traditional Chinese or English).' },
        thicknessMm: { type: 'number', description: 'Default plate thickness in mm (default 3).' },
        cableNotch: {
          type: 'object',
          properties: { widthMm: { type: 'number' }, depthMm: { type: 'number' } },
          description: 'Optional MG995 cable notch override (default 6×2 mm).'
        }
      }
    }
  },
  {
    name: 'load_work',
    description: 'Load an existing blocks.json file (or JSON object) into a session without mutating the source file.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path to blocks.json.' },
        json: { description: 'Raw JSON object or string.' }
      }
    }
  },
  {
    name: 'inspect_work',
    description: 'Return a compact summary of designs, parts, motors, and 3D assembly instances in a session.',
    inputSchema: {
      type: 'object',
      required: ['workId'],
      properties: { workId: { type: 'string' } }
    }
  },
  {
    name: 'add_part',
    description: 'Add an 8 mm standard block part (plate, bar, lshape, arms, or TT wheel) to a design.',
    inputSchema: {
      type: 'object',
      required: ['workId', 'kind'],
      properties: {
        workId: { type: 'string' },
        design: { type: 'string', description: 'Design tab name (auto-created if new).' },
        id: { type: 'string', description: 'Friendly alias to reference this part in later calls.' },
        kind: { type: 'string', enum: ['plate', 'bar', 'lshape', 'arms', 'wheel'] },
        cols: { type: 'integer', description: 'Columns of holes for plate / lshape (8 mm pitch).' },
        rows: { type: 'integer', description: 'Rows of holes for plate / lshape (8 mm pitch).' },
        holes: { type: 'integer', description: 'Hole count for bar (at least 2).' },
        armRows: { type: 'integer', description: 'Arm width in hole rows for lshape (default 1).' },
        arms: {
          type: 'array',
          items: {
            type: 'object',
            required: ['holes', 'angleDeg'],
            properties: { holes: { type: 'integer' }, angleDeg: { type: 'number' } }
          },
          description: '2-3 arms radiating from center hole (first arm angleDeg=0).'
        },
        diameterMm: { type: 'number', description: 'Wheel outer diameter in mm (default 65).' },
        widthMm: { type: 'number', description: 'Bar width or wheel width in mm.' },
        thicknessMm: { type: 'number' },
        origin: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } },
        angleDeg: { type: 'number', description: 'Initial rotation around p1 in degrees.' },
        drill: { type: 'string', enum: ['all'], description: 'Set "all" to machine all unused grid holes.' },
        ground: { type: 'boolean', description: 'Ground two corner/end holes as frame.' },
        color: { type: 'string', description: 'Hex color #RRGGBB.' },
        name: { type: 'string' }
      }
    }
  },
  {
    name: 'mount_motor',
    description: 'Mount a TT, N20, or MG995 actuator on a plate hole [col, row] (1-based) or world, optionally driving a bar/outputPlate/wheel.',
    inputSchema: {
      type: 'object',
      required: ['workId', 'design', 'motorType'],
      properties: {
        workId: { type: 'string' },
        design: { type: 'string' },
        id: { type: 'string' },
        motorType: { type: 'string', enum: ['tt', 'n20', 'mg995'] },
        on: { type: 'string', description: 'Host plate alias/id, or "world".' },
        hole: { description: '1-based hole spec on host: [col, row] for plate, integer k for bar.' },
        face: { type: 'string', enum: ['back', 'front'] },
        orientation: { type: 'string', enum: ['follow-frame', 'horizontal', 'vertical'] },
        angleDeg: { type: 'number' },
        reversed: { type: 'boolean' },
        servo: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '[startDeg, endDeg] for mg995.' },
        drives: { type: 'string', description: 'Output bar or wheel alias/id to attach.' },
        driveEnd: { type: 'string', enum: ['p1', 'p2'] },
        outputPlate: { type: 'boolean', description: 'Convert driven bar into 3-row standard output plate.' }
      }
    }
  },
  {
    name: 'insert_pin',
    description: 'Connect two parts in the same design at their 1-based holes with a rotatable or locked pin; automatically aligns free parts or closes a dyad loop.',
    inputSchema: {
      type: 'object',
      required: ['workId', 'design', 'partA', 'holeA', 'partB', 'holeB'],
      properties: {
        workId: { type: 'string' },
        design: { type: 'string' },
        partA: { type: 'string' },
        holeA: { description: '1-based hole spec: [col, row], integer k, "center", or "arm1:k".' },
        partB: { type: 'string' },
        holeB: { description: '1-based hole spec: [col, row], integer k, "center", or "arm1:k".' },
        locked: { type: 'boolean', description: 'Set true for relative locked pin (pinLock).' },
        branch: { type: 'integer', enum: [1, -1], description: 'Closure branch selector (+1 or -1) for two-circle dyad closure.' }
      }
    }
  },
  {
    name: 'place_design',
    description: 'Place a design into 3D assembly on xy/xz/yz plane. Repeating the same design creates a synchronized shared instance.',
    inputSchema: {
      type: 'object',
      required: ['workId', 'design'],
      properties: {
        workId: { type: 'string' },
        design: { type: 'string' },
        as: { type: 'string', description: 'Alias for this assembly occurrence.' },
        plane: { type: 'string', enum: ['xy', 'xz', 'yz'] }
      }
    }
  },
  {
    name: 'mate_designs',
    description: 'Position and optionally fasten two assembly occurrences using simultaneous faceRelations (mate/flush/center) and optional tab-nut or bracket fastener.',
    inputSchema: {
      type: 'object',
      required: ['workId', 'child', 'host', 'relations'],
      properties: {
        workId: { type: 'string' },
        child: { type: 'string' },
        host: { type: 'string' },
        childPart: { type: 'string' },
        hostPart: { type: 'string' },
        relations: {
          type: 'array',
          items: {
            type: 'object',
            required: ['kind', 'host', 'child'],
            properties: {
              kind: { type: 'string', enum: ['mate', 'face-to-face', 'flush', 'center'] },
              host: { description: 'Face name or [faceA, faceB] pair for center.' },
              child: { description: 'Face name or [faceA, faceB] pair for center.' },
              offsetMm: { type: 'number' }
            }
          }
        },
        fastener: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: ['tab-nut', 'bracket'] },
            setCount: { type: 'integer', minimum: 1, maximum: 6 },
            alongMm: { type: 'number' },
            peers: { type: 'array', items: { type: 'object' } }
          }
        },
        reselect: { type: 'boolean' }
      }
    }
  },
  {
    name: 'build_recipe',
    description: 'Execute a declarative block recipe (designs + assembly) in one call and automatically run check_work.',
    inputSchema: {
      type: 'object',
      required: ['recipe'],
      properties: {
        recipe: { type: 'object' },
        outPath: { type: 'string', description: 'Optional path to save the generated blocks.json.' },
        check: { type: 'boolean', description: 'Run check_work after building (default true).' }
      }
    }
  },
  {
    name: 'check_work',
    description: 'Run full verification: schema/envelope roundtrip, share roundtrip, DOF, full-stroke motion per motor, strict plate machining, 3D material interference, and SVG/DXF export.',
    inputSchema: {
      type: 'object',
      required: ['workId'],
      properties: {
        workId: { type: 'string' },
        checkExport: { type: 'boolean' },
        checkMaterial: { type: 'boolean' },
        sampleAngles: { type: 'array', items: { type: 'number' } }
      }
    }
  },
  {
    name: 'save_work',
    description: 'Serialize the session as a standard editable blocks.json (with blocks-envelope when needed).',
    inputSchema: {
      type: 'object',
      required: ['workId'],
      properties: {
        workId: { type: 'string' },
        outPath: { type: 'string', description: 'If provided, write JSON to disk; otherwise return payload.' }
      }
    }
  }
];

export async function handleJsonRpc(msg) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' } };
  }
  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id');
  if (msg.method === 'notifications/initialized') return null;
  if (msg.method === 'ping') return hasId ? { jsonrpc: '2.0', id: msg.id, result: {} } : null;
  if (msg.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        serverInfo: { name: 'cadcam-blocks', version: APP_VERSION },
        capabilities: { tools: {} }
      }
    };
  }
  if (msg.method === 'tools/list') {
    return { jsonrpc: '2.0', id: msg.id, result: { tools: MCP_TOOLS } };
  }
  if (msg.method === 'tools/call') {
    const name = msg.params?.name;
    const args = msg.params?.arguments || {};
    const fn = TOOL_HANDLERS[name];
    if (!fn) {
      return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    }
    try {
      const result = await fn(args);
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          isError: !result?.ok
        }
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ ok: false, code: 'internal_error', message: err.message || String(err) }, null, 2) }],
          isError: true
        }
      };
    }
  }
  return hasId ? { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } } : null;
}

if (import.meta.url === `file://${process.argv[1]?.replaceAll('\\', '/')}` || process.argv[1]?.endsWith('blocks-mcp.mjs')) {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async line => {
    const trimmed = line.trim();
    if (!trimmed || /^Content-Length:/i.test(trimmed)) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
      return;
    }
    const response = await handleJsonRpc(msg);
    if (response) process.stdout.write(JSON.stringify(response) + '\n');
  });
}
