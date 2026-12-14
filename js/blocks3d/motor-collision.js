/** Pure 3D motor body envelopes for material interference checks. Shared across audits, recipes, and agent API. */
import {IDENTITY_4} from './orthogonal-3d.js';
import {FABRICATION_DEFAULTS} from '../blocks/fabrication-profile.js';

const MG995_HEIGHT_MM = 38;
const TT_GEARBOX = {len: 37, width: 22.5, thick: 16, inset: 11};
const TT_CAN = {len: 22, width: 20.2, thick: 15.4, overlap: 2};
const N20_BODY = {width: 12, height: 10, thick: 26};

function boxOutline(m, u0, u1, v0, v1) {
  const dx = m.dir ? m.dir.x : 0, dy = m.dir ? m.dir.y : -1;
  return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => ({
    x: m.x + u * dx - v * dy,
    y: m.y + u * dy + v * dx,
  }));
}

function shiftedMatrix(baseMatrix, z0) {
  const M = baseMatrix.slice();
  for (let i = 0; i < 3; i++) M[12 + i] += M[8 + i] * z0;
  return M;
}

/**
 * Derive world-space motor collision solids matching viewer.js / fabrication-profile.js.
 * Pass the returned array as `collisionParts` into `checkMaterialInterference`.
 */
export function motorCollisionParts(model, fabrication = FABRICATION_DEFAULTS, {types} = {}) {
  const out = [];
  const allow = types ? new Set(types) : null;
  const mg = fabrication?.mg995Mount || FABRICATION_DEFAULTS.mg995Mount;
  const scopes = [{id: '', model, matrix: IDENTITY_4}, ...(model?.orthogonal || [])];

  for (const scope of scopes) {
    for (const m of (scope.model?.motors || [])) {
      const type = m.type || 'tt';
      if (allow && !allow.has(type)) continue;
      const sgn = m.face ? m.shaftDirection : 1;
      const baseZ = m.face ? m.mountZ : (Number.isFinite(m.mountZ) ? m.mountZ : 0);

      if (type === 'mg995') {
        const L = mg.bodyLengthMm ?? 41.2;
        const W = mg.bodyWidthMm ?? 20.2;
        const inset = mg.shaftOffsetMm ?? 10;
        const z = m.face ? m.mountZ : (Number.isFinite(m.mountZ) ? m.mountZ : 0) - 1;
        const z0 = sgn === -1 ? z : z - MG995_HEIGHT_MM;
        out.push({
          partId: `servo-body:${m.id}`,
          moduleId: `motor:${m.id}`,
          pickKey: `motor:${m.id}`,
          geometry: {
            kind: 'servo-body-envelope',
            thicknessMm: MG995_HEIGHT_MM,
            outlines: [boxOutline(m, -inset, L - inset, -W / 2, W / 2)],
            holes: [],
            cutouts: [],
          },
          pose: {matrix: shiftedMatrix(scope.matrix, z0)},
        });
      } else if (type === 'n20') {
        const z0 = sgn === -1 ? baseZ : baseZ - N20_BODY.thick;
        out.push({
          partId: `motor-body:${m.id}`,
          moduleId: `motor:${m.id}`,
          pickKey: `motor:${m.id}`,
          geometry: {
            kind: 'motor-body',
            thicknessMm: N20_BODY.thick,
            outlines: [boxOutline(m, -N20_BODY.width / 2, N20_BODY.width / 2, -N20_BODY.height / 2, N20_BODY.height / 2)],
            holes: [],
            cutouts: [],
          },
          pose: {matrix: shiftedMatrix(scope.matrix, z0)},
        });
      } else {
        // TT gearbox + flat-sided 130 DC motor can (real 15.4 mm thickness stays inside 16 mm gearbox).
        const z0 = sgn === -1 ? baseZ : baseZ - TT_GEARBOX.thick;
        const canInsetZ = (TT_GEARBOX.thick - TT_CAN.thick) / 2;
        const gearEndU = TT_GEARBOX.len - TT_GEARBOX.inset;
        out.push({
          partId: `motor-body:${m.id}:gearbox`,
          moduleId: `motor:${m.id}`,
          pickKey: `motor:${m.id}`,
          geometry: {
            kind: 'motor-body',
            thicknessMm: TT_GEARBOX.thick,
            outlines: [boxOutline(m, -TT_GEARBOX.inset, gearEndU, -TT_GEARBOX.width / 2, TT_GEARBOX.width / 2)],
            holes: [],
            cutouts: [],
          },
          pose: {matrix: shiftedMatrix(scope.matrix, z0)},
        });
        out.push({
          partId: `motor-body:${m.id}:can`,
          moduleId: `motor:${m.id}`,
          pickKey: `motor:${m.id}`,
          geometry: {
            kind: 'motor-body',
            thicknessMm: TT_CAN.thick,
            outlines: [boxOutline(m, gearEndU, gearEndU + TT_CAN.len - TT_CAN.overlap, -TT_CAN.width / 2, TT_CAN.width / 2)],
            holes: [],
            cutouts: [],
          },
          pose: {matrix: shiftedMatrix(scope.matrix, z0 + canInsetZ)},
        });
      }
    }
  }
  return out;
}
