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
import { TOOL_HANDLERS, closeCanvas, panelSettingsHelp } from './blocks-agent-api.mjs';

const PROTOCOL_VERSION = '2024-11-05';

const INSTRUCTIONS = `機構積木（cadcam）：8 mm 標準積木與板件傢俱的設計工具。繁體中文回覆使用者。
流程：open_canvas → 請使用者開啟回傳網址 → read_canvas → 用 workId 在草稿修改 → check_work → propose_to_canvas → proposal_status。
畫布空白時也可以 create_work 再提案。
規則：
- 先讀後改；使用者改過作品、套用或退回之後要重新 read_canvas。
- 一次只提一案，新提案會取代尚未決定的舊提案。
- 你不能套用、覆蓋或存檔使用者的作品，只有使用者在畫面按「套用」。
- 孔距固定 8 mm，孔位用 1-based 座標。板厚沿用作品設定（預設 3 mm）；板件傢俱板厚 2.5–3.5 mm。
- 誠實回報：check 的錯誤與加工警告照實轉告；實物配合、承載、磨耗一律未驗證。`;

const workIdOnly = { type: 'string' };
export const MCP_TOOLS = [
  {
    name: 'open_canvas',
    description: 'Start the local bridge (127.0.0.1 only) and return the URL the user opens in a browser; reports whether a page is connected.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'read_canvas',
    description: 'Read the work currently on the user page into a new session. Returns workId, summary, root parts, panel products and the selected parts. Edit that workId, then propose_to_canvas.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'propose_to_canvas',
    description: 'Send a draft to the page as a proposal. The software re-checks it and lists the changes; only the user can apply it. A new proposal replaces an undecided one.',
    inputSchema: {
      type: 'object',
      required: ['workId', 'title'],
      properties: {
        workId: { type: 'string', description: 'From read_canvas (or create_work when the canvas is empty).' },
        title: { type: 'string', maxLength: 80, description: '繁體中文短標題。' },
        reason: { type: 'string', maxLength: 600, description: '給使用者看的說明（會標示為 AI 說明）。' }
      }
    }
  },
  {
    name: 'proposal_status',
    description: 'waiting / applied / rejected (with the user reason) / stale / superseded. Optionally wait up to 60 seconds for a decision.',
    inputSchema: { type: 'object', required: ['proposalId'], properties: { proposalId: { type: 'string' }, waitSeconds: { type: 'number', minimum: 0, maximum: 60 } } }
  },
  {
    name: 'list_panel_products',
    description: 'List panel furniture kinds (organizer, stack, cabinet, rack, napkin, tote, bin) with their settings, and with workId the ones already in the work.',
    inputSchema: { type: 'object', properties: { workId: workIdOnly } }
  },
  {
    name: 'panel_product',
    description: `Add a finger-jointed panel product, or change one as a whole (give part = any panel id of it). Only pass the settings to change.\n${panelSettingsHelp()}`,
    inputSchema: {
      type: 'object',
      required: ['workId'],
      properties: {
        workId: workIdOnly,
        kind: { type: 'string', enum: ['organizer', 'stack', 'cabinet', 'rack', 'napkin', 'tote', 'bin'], description: 'Required when adding.' },
        settings: { type: 'object' },
        part: { type: 'string', description: 'Existing panel part id; omit to add a new product.' }
      }
    }
  },
  {
    name: 'set_drawer_open',
    description: 'Set how far (mm) a drawer of a cabinet is pulled out. part = a panel id of that drawer box.',
    inputSchema: { type: 'object', required: ['workId', 'part', 'open'], properties: { workId: workIdOnly, part: { type: 'string' }, open: { type: 'number', minimum: 0 } } }
  },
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
    name: 'make_cabinet',
    description: 'Generate a flat-panel cabinet, shelf or open box from its maximum outer size. All joints, drawers and clearances are computed and collision-checked. Sizes are mm (1 cm = 10 mm). Missing outer sizes or open faces are rejected, never guessed: ask the user. Doors, handles and wheels are not supported. Fit, retention and load are not physically verified.',
    inputSchema: {
      type: 'object',
      required: ['brief'],
      properties: {
        workId: { type: 'string', description: 'Optional existing session to add the cabinet to; omitted creates a new one.' },
        outPath: { type: 'string', description: 'Optional path to save the editable blocks.json.' },
        brief: {
          type: 'object',
          additionalProperties: false,
          required: ['widthMm', 'depthMm', 'heightMm', 'open'],
          properties: {
            format: { type: 'string', enum: ['cadcam-shell-v1'] },
            widthMm: { type: 'number', minimum: 40, maximum: 420 },
            depthMm: { type: 'number', minimum: 40, maximum: 420 },
            heightMm: { type: 'number', minimum: 20, maximum: 420 },
            thicknessMm: { type: 'number', minimum: 2.5, maximum: 3.5, description: 'Measured board thickness (default 3).' },
            open: { type: 'array', items: { type: 'string', enum: ['front', 'back', 'top'] }, description: 'Removed faces: ["front"], ["front","back"], ["front","top"], or ["top"] for an open box without layers.' },
            layers: {
              type: 'array', minItems: 1, maxItems: 6, description: 'Bottom to top. Each layer has either use, or cols for 2-3 left-to-right compartments. Dividers in adjacent layers must align or be at least 12 mm apart.',
              items: { type: 'object', additionalProperties: false, properties: { use: { type: 'string', enum: ['drawer', 'open'] }, cols: { type: 'array', minItems: 2, maxItems: 3, items: { type: 'object', additionalProperties: false, required: ['use'], properties: { use: { type: 'string', enum: ['drawer', 'open'] }, widthMm: { type: 'number', minimum: 15, description: 'Clear width; omitted compartments share the rest equally.' } } } }, clearMm: { type: 'number', minimum: 15, description: 'Clear height; omitted layers share the rest equally.' } } }
            },
            note: { type: 'string' }
          }
        }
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
        cncDiameterMm: { type: 'number', description: 'CNC tool diameter for the machinability warnings (default: the work fabrication setting).' },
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
  },
  {
    name: 'list_modules',
    description: 'List all standardized built-in modules in the catalog (21 accepted single/composite modules, legacy count, and open-only sources).',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'inspect_module',
    description: 'Read-only inspection of a module instance in a session (with workId) or a built-in catalog module (without workId).',
    inputSchema: {
      type: 'object',
      required: ['moduleId'],
      properties: {
        workId: { type: 'string', description: 'Optional session workId; omit to inspect a catalog module.' },
        moduleId: { type: 'string', description: 'Module ID or name in session, or catalog module ID.' },
        includeGeometry: { type: 'boolean', description: 'Compute 3D world pose geometry and transfer path.' },
        includeEnvelope: { type: 'boolean', description: 'Compute static 2D bounds and sampled motion envelope.' },
        includeFabrication: { type: 'boolean', description: 'Run scoped DXF export check and hardware inventory.' },
        pose: { type: 'object', description: 'Optional pose override (e.g. { theta: 0 }).' }
      }
    }
  },
  {
    name: 'suggest_modules',
    description: 'Suggest accepted built-in modules matching a functional or task goal, including slot-limit checks and honest unverified caveats.',
    inputSchema: {
      type: 'object',
      properties: {
        workId: { type: 'string', description: 'Optional session workId to check slot budget and join compatibility.' },
        goal: {
          type: 'object',
          description: 'Functional/task requirements (primaryUse, gripKind, keywords, task: { kind, ballDiameterMm, liftHeightMm, exitDirection, requireDualSupport }).'
        },
        limit: { type: 'integer', minimum: 0, description: 'Maximum candidate count (default 5).' }
      }
    }
  },
  {
    name: 'propose_module_composition',
    description: 'Propose adding and optionally mounting a module onto a session work inside an isolated draft (read-only; returns proposalId when canApply).',
    inputSchema: {
      type: 'object',
      required: ['workId'],
      properties: {
        workId: { type: 'string' },
        moduleId: { type: 'string', description: 'Built-in catalog module ID (e.g. roller-frame, scissor-lift).' },
        template: { type: 'object', description: 'Optional custom module template object.' },
        mount: { type: 'boolean', description: 'Whether to mount onto host (default true when existing modules or hostModuleId exist).' },
        hostModuleId: { type: 'string', description: 'Host module ID or name.' },
        hostPartId: { type: 'string', description: 'Host plate/part ID or "frame".' },
        hostFace: { type: 'string', enum: ['top', 'bottom', 'front', 'back', 'left', 'right'] },
        childPart: { type: 'string', description: 'Child fixed plate/part ID.' },
        childFace: { type: 'string', enum: ['top', 'bottom', 'front', 'back', 'left', 'right'] },
        quarterTurns: { type: 'integer' },
        offsetU: { type: 'number' },
        offsetV: { type: 'number' },
        fastenerKind: { type: 'string', enum: ['none', 'tab-nut', 'bracket'] },
        tabNut: { type: 'object' },
        offsets: { type: 'object' },
        task: { type: 'object', description: 'Task requirements to verify against the composed candidate.' },
        strictTask: { type: 'boolean' },
        chassisId: { type: 'string', description: 'Chassis module ID or name for directional task checks.' },
        chassisForward: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } }
        },
        chassisUp: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } }
        },
        pose: { type: 'object' },
        includeWork: { type: 'boolean', description: 'Include full candidateWork/positionedWork snapshot (default false).' }
      }
    }
  },
  {
    name: 'apply_module_composition',
    description: 'Commit a previously proposed composition (proposalId) onto the session work, pushing an undo entry and rejecting stale proposals.',
    inputSchema: {
      type: 'object',
      required: ['workId', 'proposalId'],
      properties: {
        workId: { type: 'string' },
        proposalId: { type: 'string' }
      }
    }
  },
  {
    name: 'undo_work',
    description: 'Undo the most recent module composition only if no subsequent edits would be lost. Returns stale_undo and keeps the work unchanged otherwise.',
    inputSchema: {
      type: 'object',
      required: ['workId'],
      properties: {
        workId: { type: 'string' }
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
        capabilities: { tools: {} },
        instructions: INSTRUCTIONS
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
  // stdout 只放 JSON-RPC；其他模組的輸出改走 stderr。
  console.log = console.info = console.debug = console.error;
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const running = new Set();
  const answer = async line => {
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
  };
  rl.on('line', line => {
    const job = answer(line).catch(error => console.error(error)).finally(() => running.delete(job));
    running.add(job);
  });
  // AI 端關閉輸入：關掉橋接、回完手上的請求後結束，不留孤兒行程。
  rl.on('close', async () => {
    await closeCanvas().catch(error => console.error(error));
    await Promise.allSettled([...running]);
    await closeCanvas().catch(() => {});
    process.stdout.write('', () => process.exit(0));
  });
}
