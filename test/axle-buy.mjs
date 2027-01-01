// 長軸組是買的零件：列在採購清單，不進切割檔；法蘭座孔距未量實物要提醒（docs/SDD-MECH-LANG.md「8 mm 長軸」）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { ACTUATOR_SPECS, defaultSpecIdForMotorType as defaultActuatorId } from '../js/core/actuator-specs.js';
import { axlePurchases } from '../js/blocks/axle-set.js';
import { parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
const jga = ACTUATOR_SPECS.find(s => s.id === defaultActuatorId('jga25')), worm = ACTUATOR_SPECS.find(s => s.id === defaultActuatorId('jgy370'));
check('JGA25：12 V、201 RPM、堵轉 2.65 kg·cm、1 A', jga?.voltage === 12 && jga.noLoadRpm === 201 && Math.abs(jga.stallTorqueNmm / 98.0665 - 2.65) < 0.01 && jga.stallCurrentA === 1);
check('蝸輪：12 V、12 RPM、扭力用保守的 5.6，並標未實測', worm?.voltage === 12 && worm.noLoadRpm === 12 && Math.abs(worm.stallTorqueNmm / 98.0665 - 5.6) < 0.01 && /未實測/.test(worm.note));
const t = `【左側板組】
左側板 板 11×15
投球臂 桿 20孔 抬高2
【右側板組】
右側板 板 11×15
【馬達座板組】
馬達座板 板 11×11
M1 馬達 JGA25 裝在 馬達座板(6,4) 聯軸器帶動 投球臂
投球臂 長軸穿過 左側板(6,4) 右側板(6,4) 法蘭座
右側板 螺絲鎖在 左側板 隔柱110 貼下面到上面 貼合下到上距110 置中左右到左右距0 置中前後到前後距0 對孔(2,14)(2,14) 對孔(10,14)(10,14) 對孔(2,2)(2,2) 對孔(10,2)(10,2)
馬達座板 螺絲鎖在 左側板 隔柱45 貼上面到下面 貼合上到下距45 齊邊左到左距0 齊邊後到後距0 對孔(2,2)(2,2) 對孔(10,2)(10,2) 對孔(2,10)(2,10) 對孔(10,10)(10,10)
`, p = parse(t), r = p.ok ? await build(p.model) : p; check('做得出來', r.ok, r.reason);
if (r.ok) { const b = axlePurchases(r.work), n = re => b.filter(x => re.test(x.name)).reduce((s, x) => s + x.qty, 0), one = re => b.find(x => re.test(x.name)); check('採購：軸 1、608ZZ 2、聯軸器 1、法蘭座 1、JGA25 1', n(/8 mm 軸/) === 1 && n(/608ZZ/) === 2 && n(/聯軸器/) === 1 && n(/法蘭座/) === 1 && n(/JGA25/) === 1, JSON.stringify(b)); check('軸寫出要切多長', /\d+ ?mm/.test(one(/8 mm 軸/)?.note || '')); check('聯軸器寫 4 對 8', /4.*8/.test(one(/聯軸器/)?.name || '')); check('法蘭座提醒先量孔距', /24/.test(one(/法蘭座/)?.note || '') && /量/.test(one(/法蘭座/)?.note || '')); }
check('沒有長軸就是空清單', axlePurchases({ comps: [], modules: [], params: {} }).length === 0);
report('axle-buy');
