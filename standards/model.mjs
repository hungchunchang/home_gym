// 照身材算動作角度的公式（平面、靜止的簡化模型）。長度單位隨意，同一個人用同一種就好；角度都是度。
// 算出來的是「這個身材大約會落在哪裡」，不能拿來判斷會不會受傷。每條公式有沒有跟真人量的數字對過，寫在 moves/*.json 的 personal.ok。
// 身體各段的重量和重心位置：Winter, Biomechanics and Motor Control of Human Movement（人體測量表）。
const R = Math.PI / 180;
export const HEIGHT_RATIO = { thigh: 0.245, shank: 0.246, trunk: 0.288, foot: 0.152 }; // 占身高的比例
const MASS = { hat: 0.678, thigh: 0.2, shank: 0.093, foot: 0.029 };
const COM = { hat: 0.626, thigh: 0.433, shank: 0.433 };
export const MID = 0.25; // 腳踝到腳掌中間的水平距離，占腳長

export const fromHeight = h => Object.fromEntries(Object.entries(HEIGHT_RATIO).map(([k, v]) => [k, v * h]));
// 肩寬（兩邊肩峰之間）占身高的比例：Heinz 等 2003 量的 507 位成人，女 0.222、男 0.232，這裡不分男女取整體的平均。
export const SHOULDER_RATIO = 0.227;
/** 只知道身高：「我的身材」那四個長度照平均比例估。同身高的人大腿、小腿各差 1.5 公分上下（Simon 等 2023），所以只是估計；角度跟一般身材算出來一樣，會變的只有公分數 */
export const byHeight = h => ({ thigh: HEIGHT_RATIO.thigh * h, shank: HEIGHT_RATIO.shank * h, trunk: HEIGHT_RATIO.trunk * h, shoulders: SHOULDER_RATIO * h });

const solve = (f, lo, hi) => {
  let a = f(lo);
  if (a * f(hi) > 0) return null;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2, v = f(m); if (a * v <= 0) hi = m; else { lo = m; a = v; } }
  return (lo + hi) / 2;
};

/* 深蹲到大腿平行地面：重心在腳掌中間時，上身要前傾幾度（跟鉛直線的夾角）。
   body：thigh、shank、trunk、foot；ankle：腳踝能往前彎幾度；load：槓鈴是體重的幾倍（放在肩膀的高度）。
   回傳 { trunk, diff（上身減小腿）}；這個身材和腳踝蹲不到那麼低（會往後倒）是 null */
export function squatLean(body, ankle, load = 0) {
  const { thigh, shank, trunk, foot } = body, mid = MID * foot, kx = shank * Math.sin(ankle * R), hx = kx - thigh;
  const f = t => {
    const s = Math.sin(t * R);
    return (MASS.hat * (hx + COM.hat * trunk * s) + MASS.thigh * (kx - COM.thigh * thigh) + MASS.shank * kx * (1 - COM.shank) + MASS.foot * mid + load * (hx + trunk * s)) / (1 + load) - mid;
  };
  const t = solve(f, 0, 90);
  return t == null ? null : { trunk: t, diff: t - ankle };
}

/* 分腿蹲的前後腳距離：差不多一個腿長（Song 2023 比過 50–120%，建議 100%） */
export const splitStep = leg => ({ min: leg, max: leg * 1.2, std: leg });

/* 臥推握距：肩寬（兩邊肩峰的距離）的 1 倍以上、1.5 倍以下（Noteboom 2024） */
export const benchGrip = shoulders => ({ min: shoulders, max: shoulders * 1.5 });

/* 窄握臥推：肩寬的 0.95–1 倍（Lockie 2017、Saeterbakken 2017 用的握距） */
export const narrowGrip = shoulders => ({ min: shoulders * 0.95, max: shoulders });

/* 滑輪下拉：肩寬的 1–2 倍，背闊肌的用力差不多（Buonsenso 2025、Andersen 2014） */
export const pulldownGrip = shoulders => ({ min: shoulders, max: shoulders * 2 });
