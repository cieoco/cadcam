// 3D 量測的算式：孔距、邊、面、同軸與不平行的情況；並用真的底盤核對已知尺寸。
import { check, report } from './_harness.mjs';
import { featuresOf, measure, tellMeasure, tellParts } from '../js/blocks/measure.js';
import { startRobot } from './_robot-rig.mjs';
import { solidsAt } from '../js/blocks/seat-rule.js';

const near = (a, b, e = .01) => Math.abs(a - b) < e, hole = (p, n = [0, 0, 1]) => ({ kind: 'hole', p, n, r: 1.6 }), face = (p, n) => ({ kind: 'face', p, n }), edge = (a, b, p = a) => ({ kind: 'edge', a, b, p });
let r = measure(hole([0, 0, 0]), hole([24, 32, 45])); check('平行的孔量中心距，不受兩片板高低影響', near(r.mm, 40) && r.how.startsWith('孔距') && near(r.parts.z, 0), JSON.stringify(r));
r = measure(hole([5, 5, 0]), hole([5, 5, 42])); check('同一軸線的孔量相隔多遠', near(r.mm, 42) && r.how.startsWith('同一軸線'), JSON.stringify(r));
r = measure(hole([0, 0, 0]), hole([30, 0, 40], [0, 1, 0])); check('不平行的孔量兩點', near(r.mm, 50) && r.how === '兩點距離');
r = measure(face([0, 0, 3], [0, 0, 1]), face([50, 20, 45], [0, 0, -1])); check('平行面量垂直距離', near(r.mm, 42) && r.how === '兩面距離' && near(r.parts.x, 0));
r = measure(face([0, 0, 3], [0, 0, 1]), face([50, 0, 3], [0, 0, 1])); check('同一平面上改量兩點', near(r.mm, 50) && r.how === '兩點距離');
r = measure(face([0, 0, 0], [0, 0, 1]), face([30, 0, 40], [1, 0, 0])); check('反例：不平行的面不冒充垂直距離', near(r.mm, 50) && r.how === '兩點距離');
r = measure(edge([0, 0, 0], [100, 0, 0], [20, 0, 0]), edge([0, 60, 0], [100, 60, 0], [90, 60, 0])); check('平行邊量垂直距離，和點哪裡無關', near(r.mm, 60) && r.how === '兩邊距離');
for (const [a, b] of [[hole([30, 8, 0]), edge([0, 0, 3], [100, 0, 3], [70, 0, 3])], [edge([0, 0, 3], [100, 0, 3], [70, 0, 3]), hole([30, 8, 0])]]) { r = measure(a, b); check('孔中心到邊：先點哪個都一樣，不含板厚', near(r.mm, 8) && r.how === '孔中心到邊', JSON.stringify(r)); }
r = measure(hole([0, 0, 10]), face([40, 40, 52], [0, 0, 1])); check('孔中心到面', near(r.mm, 42) && r.how === '孔中心到面');
r = measure(edge([0, 0, 0], [50, 0, 0], [10, 0, 0]), face([0, 0, 25], [0, 0, 1])); check('平行的邊到面', near(r.mm, 25) && r.how === '邊到面');
check('文字取一位小數並列出三個方向', tellMeasure({ how: '孔距', mm: 40.04 }) === '孔距 40 mm' && tellParts({ parts: { x: 24, y: 32.06, z: 0 } }) === '前後 24・左右 32.1・高低 0');
r = measure(hole([5, 7, 0]), hole([5, 7, 0])); check('同一位置量兩次只說「同一個位置」', r.how === '同一個位置' && r.mm < .05 && tellMeasure(r) === '同一個位置', JSON.stringify(r));
r = measure(hole([0, 0, 0]), hole([.1, 0, 10])); check('相距 0.1 mm 仍顯示數字', near(r.mm, .1) && tellMeasure(r) === '孔距（中心到中心） 0.1 mm', JSON.stringify(r));
{
  const rig = await startRobot({ chassis: 'four-wheel-box-chassis' }); await rig.build(); const parts = solidsAt(rig.work, {}).model.materialParts, named = n => parts.filter(p => rig.work.comps.find(c => c.id === p.partId)?.name.startsWith(n)), [low, high] = named('雙層車架水平板').sort((a, b) => a.pose.matrix[14] - b.pose.matrix[14]), fl = featuresOf(low), fh = featuresOf(high);
  check('兩片水平板：中心高相差 42 mm', near(high.pose.matrix[14] - low.pose.matrix[14], 42));
  const long = f => f.edges.filter(e => Math.hypot(...e.b.map((v, i) => v - e.a[i])) > 100), a = long(fl), side = a.sort((p, q) => p.a[0] - q.a[0]); r = measure({ ...side[0], p: side[0].a }, { ...side.at(-1), p: side.at(-1).a }); check('底盤板的長：量前後兩邊得 149 mm', near(r.mm, 149, .06), r.mm);
  const ax = featuresOf(named('外包 TT 輪架側板')[0]).holes.filter(h => near(h.r, 3)); r = measure(ax[0], ax.at(-1)); check('前後輪軸孔相距 104 mm，量哪一面都一樣', near(r.mm, 104) && near(r.parts.x, 104), JSON.stringify(r)); check('每個孔都有兩面的圓心', fh.holes.length === high.geometry.holes.length * 2);
}
{
  // 反例：面積算出來是 0 的三角形也會被射線打到；點選不可以因此中斷
  const THREE = await import('../js/vendor/three.module.js'), e = 1e-90, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float64Array([-e, -e, 0, e, -e, 0, 0, e, 0]), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, -1)); let hits = null; try { hits = ray.intersectObject(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))); } catch (x) { hits = x.message; }
  check('面積為零的三角形不會讓點選中斷', Array.isArray(hits) && hits.length === 1, String(hits));
}
report('measure');
