// 影片、自我檢查、設定跟著帳號走（D32）：接本機的後端（server/dev.mjs，資料庫和 R2 的替身都是這一次新開的暫存），帳號和資料都是假的；瀏覽器是靜音的。
// A 是小影的第一台裝置（裡面有課表和動作），A2 是小影的第二台裝置（一開始是空的）。
const path = require('path');
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_videos');
const PORT = +(process.env.CF_PORT || 9670);
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 影片資料夾：用瀏覽器自己的沙箱資料夾（OPFS）頂替「選擇資料夾」選到的資料夾
const PRE = `(() => { if (location.protocol !== 'http:') return; window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('vids', { create: true }); })();`;
const HELP = () => {
  window.__settle = async () => { await __t.quiet(); for (let i = 0; i < 600; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(50); }
    for (let i = 0; i < 1400 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(50);
    await __t.quiet(); };
  // 同步完、影片也傳完（傳好了會改影片的資料，又要再同步一次）
  window.__vsettle = async () => { for (let i = 0; i < 4; i++) { await __settle(); await __t.until(() => !cloudVid.busy, 30000); } await __settle(); };
  window.__signIn = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('login ' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__vsettle(); };
  window.__signOut = async () => { await cloud.fb.signOut(cloud.auth); await __settle(); };
  // 錄一段真的放得出來的影片（畫布錄 0.7 秒）
  window.__mkvid = async exId => {
    const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = c.getContext('2d'); let n = 0;
    const t = setInterval(() => { g.fillStyle = n++ % 2 ? '#135' : '#531'; g.fillRect(0, 0, 160, 90); }, 40);
    const rec = new MediaRecorder(c.captureStream(15)); const parts = []; rec.ondataavailable = e => parts.push(e.data);
    const done = new Promise(r => { rec.onstop = r; }); rec.start(); await new Promise(r => setTimeout(r, 700)); rec.stop(); await done; clearInterval(t);
    return addVideo(S.exercises.get(exId || [...S.exercises.keys()][0]), new Blob(parts, { type: rec.mimeType || 'video/webm' }), { source: 'upload', durationSec: 1 });
  };
  // 用 <video> 放這個網址：放得出來就有畫面的寬度（160）
  window.__play = async src => { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = src; document.body.append(v);
    const ok = await new Promise(r => { v.onloadeddata = () => r(true); v.onerror = () => r(false); setTimeout(() => r(null), 10000); });
    const out = { ok, w: v.videoWidth, err: v.error && v.error.code }; v.remove(); return out; };
  window.__syncLine = async () => { if (location.hash !== '#/settings') await __t.go('#/settings'); await __t.quiet(); const el = document.querySelector('#cloud-sync'); return el ? el.textContent : null; };
  window.__vid = id => { const v = S.videos.get(id); return v ? { cloud: !!v.cloud, tooBig: !!v.tooBig, file: v.file || null } : null; };
};
(async () => {
  const be = await backend(PORT);
  const net = { put: 0, slow: 0, first: 0, firstId: null };   // put：給 PUT /api/videos 的回應（0 是照常）；slow：PUT 慢幾毫秒；first：只有第一段傳不上去（回應這個代碼）
  const hook = async req => {
    if (req.method === 'PUT' && req.url.startsWith('/api/videos/')) {
      if (net.slow) await new Promise(r => setTimeout(r, net.slow));
      if (net.first) { const id = req.url.split('/').pop(); net.firstId = net.firstId || id; if (id === net.firstId) return { status: net.first, body: { error: { code: 'unavailable', message: 'test' } } }; }
      if (net.put) return { status: net.put, body: { error: { code: net.put === 413 ? 'too-large' : net.put === 507 ? 'resource-exhausted' : 'unavailable', message: 'test' } } };
    }
    return null;
  };
  const srvA = await front(SITE_DIR, be.url, hook), srvA2 = await front(DEPLOY_DIR, be.url);
  const A = await open(srvA.url + '/' + encodeURIComponent('運動筆記.html'), 'vidA', { pre: PRE });
  const A2 = await open(srvA2.url + '/', 'vidA2', { pre: PRE, plans: 0 });
  for (const p of [A, A2]) { await p.ev(HELP); await p.ev(() => __settle()); }

  // ---------- 1. 錄好的影片在背景傳上去 ----------
  await A.ev(() => __signIn('vid1', 'vid@example.com', '小影'));
  const uid = await A.ev(() => cloudMe());
  net.slow = 1500;
  const up = await A.ev(async () => {
    await __t.go('#/settings'); await __t.quiet();
    const v = await __mkvid(); const id = v.id;
    let during = null;   // 影片還在傳的時候（設定頁開著）：同步已經做完了，那一行說還有一段沒上傳
    await __t.until(() => !!cloudVid.busy && cloudVid.known && cloudVid.left === 1, 15000);
    if (cloudVid.busy) { await __t.frames(); during = { syncBusy: !!cloud.busy, left: cloudVid.left, line: document.querySelector('#cloud-sync').textContent }; }
    await __vsettle();
    return { id, during, v: __vid(id), left: cloudVid.left, line: await __syncLine(), size: v.size, blob: !!(await DB.get('blobs', id)) };
  });
  net.slow = 0;
  const keys1 = be.r2.keys(), meta1 = await be.admin(`users/${uid}/videos`);
  check('V1 a new recording is uploaded in the background: while it is going, syncing is already done and the status line\'s second line says "影片還有 1 段沒上傳"; afterwards it is in the cloud under this account, marked uploaded ("影片都已上傳"), and the local copy stays',
    up.during && !up.during.syncBusy && up.during.left === 1 && /^\d{4}\/.+\n影片還有 1 段沒上傳$/.test(up.during.line) && up.v.cloud && up.left === 0 && /^\d{4}\/.+\n影片都已上傳$/.test(up.line) && up.blob
    && eq(keys1, [`u/${uid}/${up.id}`]) && be.r2.size(keys1[0]) === up.size, { up, keys1 });
  const m1 = meta1.length === 1 ? JSON.parse(meta1[0].data.d) : null;
  check('V2 the video details are synced too (only the owner can read them; with the thumbnail, marked uploaded)', m1 && m1.id === up.id && m1.cloud === true && /^data:image\//.test(m1.thumb || '') && !('file' in m1), m1 && Object.keys(m1));

  // ---------- 2. 這台裝置上的檔案不見了：從雲端放 ----------
  const fromCloud = await A.ev(async id => {
    await rawDel('blobs', id); urlCache.clear();
    const src = await videoUrl(id); return { src, play: await __play(src) };
  }, up.id);
  const gets = srvA.seen.filter(x => x.method === 'GET' && x.url === `/api/videos/${up.id}`).map(x => x.status);
  check('V3 with the copy in this browser wiped, the video still plays, streamed from the cloud (the player asks for ranges)', fromCloud.src === `/api/videos/${up.id}` && fromCloud.play.ok === true && fromCloud.play.w === 160 && gets.length > 0 && gets.every(s => s === 200 || s === 206), { fromCloud, gets });
  const dl = await A.ev(async id => { const b = await videoFile(id); return b ? b.size : null; }, up.id);
  check('V4 download and backup also get it from the cloud', dl === up.size, dl);

  // ---------- 3. 第二台裝置：同一個帳號，看得到、放得出來 ----------
  await A2.ev(async () => { S.settings.cameraId = 'camB'; S.settings.lastBackupAt = '2026-12-01T00:00:00.000Z'; await saveSettings(); });
  const noPush = await A2.ev(() => [...cloud.dirty.keys()]);
  await A2.ev(() => __signIn('vid1', 'vid@example.com', '小影'));
  const two = await A2.ev(async id => { const src = await videoUrl(id); return { v: __vid(id), n: S.videos.size, blob: !!(await DB.get('blobs', id)), src, play: await __play(src) }; }, up.id);
  check('V5 on a second device of the same account the video is listed and plays from the cloud (nothing downloaded into that browser)', two.n === 1 && two.v.cloud && !two.blob && two.src === `/api/videos/${up.id}` && two.play.ok === true && two.play.w === 160, two);

  // ---------- 4. 自我檢查：在一台做，另一台也有（雲端只有結果和日期） ----------
  const sc = await A.ev(async () => {
    await __t.go('#/about'); localStorage.setItem('exercise-notes-about-warn', 'open'); route(); await __t.quiet();
    await __t.click('開始檢查', document.querySelector('.wb-check'));
    const m = __t.modal(); const rows = m.querySelectorAll('.pq-row');
    for (let i = 0; i < rows.length; i++) { rows[i].querySelectorAll('button')[i === 3 ? 0 : 1].click(); await __t.frames(); }
    await __t.click('好了', m); await __vsettle();
    return { kv: await DB.get('kv', 'selfCheck'), res: document.querySelector('.wb-check .res').textContent, today: ymd() };
  });
  const scCloud = await be.admin(`users/${uid}/own/selfCheck`);
  const sc2 = await A2.ev(async () => { await cloudSync(); await __vsettle(); await __t.go('#/about'); localStorage.setItem('exercise-notes-about-warn', 'open'); route(); await __t.quiet(); const r = document.querySelector('.wb-check .res'); return { kv: await DB.get('kv', 'selfCheck'), res: r && r.textContent }; });
  check('V6 a self-check done on one device shows on the other device of the same account', eq(sc.kv, { at: sc.today, kind: 'see' }) && /先問過醫師，再開始$/.test(sc.res) && eq(sc2.kv, sc.kv) && sc2.res === sc.res, { sc, sc2 });
  check('V7 the cloud keeps only the result and the date — no answers, nothing about which question was "yes"', scCloud.length === 1 && eq(JSON.parse(scCloud[0].data.d), { at: sc.today, kind: 'see' }) && !/ans|true|false/.test(scCloud[0].data.d), scCloud.map(x => x.data.d));

  // ---------- 5. 設定跟著帳號走，只屬於這台裝置的不跟 ----------
  // 給 AI 的提示詞表格：自己打的身體狀況只留在這台裝置；其他項目（運動的人、要避開的…）是排課表之前要知道的事（D34），存在帳號自己的 own/needs
  const HEALTH = '右膝退化、有高血壓', WHO = '78 歲，女性', AVOID = '不要趴在地上';
  const needs = await A.ev(async (a, b, c) => {
    await __settle(); openPromptDialog(); await __t.quiet();
    for (const [k, v] of [['health', a], ['who', b], ['avoid', c]]) { const el = document.querySelector('#need-' + k); el.value = v; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); }
    await __t.frames(); const dirty = [...cloud.dirty.keys()];
    __t.modal().querySelector('.modal-x, [aria-label="關閉"]') ? __t.modal().querySelector('.modal-x, [aria-label="關閉"]').click() : document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await __settle(); return { dirty, kv: (await DB.get('kv', 'settings')).needs, own: S.needs.items };
  }, HEALTH, WHO, AVOID);
  const setA = await A.ev(async () => {
    await __t.sec('show'); await __t.quiet(); await __t.click('特大');
    S.settings.sound = false; S.settings.cameraId = 'camA'; S.settings.ai = { addr: 'http://127.0.0.1:1', model: 'm' }; await saveSettings(); await __vsettle();
    return { font: getComputedStyle(document.documentElement).fontSize };
  });
  const setCloud = await be.admin(`users/${uid}/own/settings`);
  const set2 = await A2.ev(async () => { await cloudSync(); await __vsettle(); return { s: { ...S.settings }, nd: S.needs.items, font: getComputedStyle(document.documentElement).fontSize }; });
  const sd = setCloud.length === 1 ? JSON.parse(setCloud[0].data.d) : {};
  check('V8 settings changed on one device show on the other (font size applied, sound off)', setA.font === '22px' && set2.s.fontScale === 'xl' && set2.s.sound === false && set2.font === '22px', { setA, s: set2.s, font: set2.font });
  check('V9 except what belongs to the device: the camera, the local AI address, the last backup time stay as they were there, and are not in the cloud; changing only those sends nothing',
    set2.s.cameraId === 'camB' && set2.s.ai === null && set2.s.lastBackupAt === '2026-12-01T00:00:00.000Z' && sd.fontScale === 'xl' && !['cameraId', 'ai', 'lastBackupAt', 'schedV'].some(k => k in sd) && !noPush.includes('own/settings'), { sd: Object.keys(sd), noPush });
  const sent = srvA.seen.filter(x => x.method !== 'GET').map(x => x.body).join('\n');
  const ndCloud = await be.admin(`users/${uid}/own/needs`), nd = ndCloud.length === 1 ? JSON.parse(ndCloud[0].data.d) : null;
  check('V9b the AI prompt form: the typed body condition stays only on this device (kept here, not in the synced settings, not in anything this device sent, not on the other device)',
    needs.kv && needs.kv.health === HEALTH && Object.keys(needs.kv).join() === 'health' && !needs.dirty.includes('own/settings') && eq(Object.keys(sd).sort(), ['activePlanId', 'autoplayDemo', 'birth', 'build', 'musicVol', 'voice', 'fontScale', 'loop', 'recCountdown', 'recMaxSec', 'sound', 'statsWeeks', 'timeUnit', 'lang', 'wUnit', 'formOn', 'formStd', 'person', 'mob', 'musName'].sort())
    && ![HEALTH, '右膝', '高血壓'].some(t => setCloud[0].data.d.includes(t) || sent.includes(t)) && ![WHO, AVOID].some(t => setCloud[0].data.d.includes(t)) && sent.includes('/own/settings') && set2.s.needs === null,
    { needs, sd: Object.keys(sd), sentHas: [HEALTH, WHO, AVOID].map(t => sent.includes(t)), needs2: set2.s.needs });
  check('V9c the other items in that form (who, what to avoid) are this account\'s planning needs: saved in own/needs (only the seven items, each dated) and on the other device too',
    !!nd && nd.items.who && nd.items.who.t === WHO && nd.items.avoid && nd.items.avoid.t === AVOID && Object.keys(nd.items).every(k => ['who', 'goal', 'freq', 'mins', 'gear', 'avoid', 'change'].includes(k))
    && !/右膝|高血壓/.test(ndCloud[0].data.d) && set2.nd.who && set2.nd.who.t === WHO && set2.nd.avoid && set2.nd.avoid.t === AVOID, { nd, own: needs.own, nd2: set2.nd });
  await A.shot(path.join(OUT, 'videos-settings-done-1728.png'));

  // ---------- 6. 傳不上去：太大、空間滿了、連不上 ----------
  net.put = 503;
  const pend = await A.ev(async () => { const v = await __mkvid(); await __vsettle(); await __t.go('#/settings'); await __t.quiet(); document.querySelector('#cloud-sync').scrollIntoView({ block: 'center' }); await __t.frames(); return { id: v.id, v: __vid(v.id), line: await __syncLine() }; });
  await A.shot(path.join(OUT, 'videos-settings-pending-1728.png'));
  const lineBox = async p => p.ev(() => { const el = document.querySelector('#cloud-sync'), r = el.getBoundingClientRect(), row = el.parentElement.getBoundingClientRect(); return { h: Math.round(r.height), rowH: Math.round(row.height), over: __t.overflow() }; });
  const box1728 = await lineBox(A);
  await A.size(390, 844); await A.ev(async () => { await __t.go('#/settings'); await __t.quiet(); document.querySelector('#cloud-sync').scrollIntoView({ block: 'center' }); await __t.frames(); });
  await A.shot(path.join(OUT, 'videos-settings-pending-390.png'));
  const box390 = await lineBox(A);
  check('V10 when the cloud cannot take it, the video stays here and the sync status line in settings says how many are left — the only place it shows (1728 and 390 wide, nothing overflows)',
    !pend.v.cloud && /\n影片還有 1 段沒上傳$/.test(pend.line) && box1728.over === 0 && box390.over === 0, { pend, box1728, box390 });
  net.put = 0;
  const after = await A.ev(async id => { dispatchEvent(new Event('online')); await cloudSync(); await __vsettle(); return { v: __vid(id), line: await __syncLine() }; }, pend.id);
  const box390b = await lineBox(A);
  await A.shot(path.join(OUT, 'videos-settings-done-390.png'));
  await A.size(1728, 1000);
  check('V11 back online, on the next sync it is uploaded and the line says "影片都已上傳"; the row keeps its height (nothing jumps)', after.v.cloud && /\n影片都已上傳$/.test(after.line) && be.r2.keys().includes(`u/${uid}/${pend.id}`) && box390b.rowH === box390.rowH, { after, box390, box390b });
  net.put = 413;
  const big = await A.ev(async () => { const v = await __mkvid(); await __vsettle(); return { id: v.id, v: __vid(v.id), line: await __syncLine() }; });
  net.put = 0;
  const big2 = await A.ev(async id => { await cloudSync(); await __vsettle(); return { v: __vid(id), line: await __syncLine() }; }, big.id);
  check('V12 a video bigger than the cloud takes is kept only on this device, said once in the status line, and not tried again', big.v.tooBig && !big.v.cloud && /\n1 段影片太大，只存在這台裝置$/.test(big.line) && big2.v.tooBig && !big2.v.cloud && !be.r2.keys().includes(`u/${uid}/${big.id}`), { big, big2 });
  net.put = 507;
  const full = await A.ev(async () => { const v = await __mkvid(); await __vsettle(); return { id: v.id, v: __vid(v.id), line: await __syncLine() }; });
  net.put = 0;
  check('V13 when this account\'s cloud space is full, the status line says so and the video stays here', !full.v.cloud && /\n雲端的影片空間滿了，還有 1 段沒上傳・1 段太大，只存在這台裝置$/.test(full.line), full);
  const del0 = await A.ev(async (a, b) => { await deleteVideo(a); await deleteVideo(b); cloudVid.full = false; await __vsettle(); return await __syncLine(); }, big.id, full.id);
  check('V14 deleting those, the line is back to "影片都已上傳"', /\n影片都已上傳$/.test(del0), del0);

  // 一段傳不上去，不能擋住後面的（以前會：後面的全部等著，教練一段都看不到）
  net.first = 500;
  const queue = await A.ev(async () => { const ids = []; for (let i = 0; i < 3; i++) ids.push((await __mkvid()).id); await cloudSync(); await __vsettle(); return { ids, v: ids.map(__vid), line: await __syncLine() }; });
  const stuck = queue.ids.indexOf(net.firstId);
  check('V14b one video that will not upload does not hold up the others: the rest are in the cloud, the status line counts only that one', stuck >= 0 && queue.v.every((v, i) => v.cloud === (i !== stuck)) && /\n影片還有 1 段沒上傳$/.test(queue.line), { queue, stuck });
  const tries = srvA.seen.filter(x => x.method === 'PUT' && x.url === `/api/videos/${net.firstId}`).length;
  check('V14d the one that failed is not sent again on every sync', tries === 1, tries);
  net.first = 0;
  const later = await A.ev(async ids => { for (const x of cloudVid.bad.values()) x.at = 0; await cloudVideos(); await __vsettle(); const v = ids.map(__vid), line = await __syncLine(); for (const id of ids) await deleteVideo(id); await __vsettle(); return { v, line }; }, queue.ids);
  check('V14c once it can be uploaded, it goes up on the next try', later.v.every(v => v.cloud) && /\n影片都已上傳$/.test(later.line), later);

  // ---------- 7. 影片資料夾：照樣存成檔案，也傳上去 ----------
  const fold = await A.ev(async () => {
    if (!await vdirPick(() => {})) return { picked: false };
    await __t.quiet(); const v = await __mkvid(); await __vsettle();
    return { picked: true, state: vdir.state, v: __vid(v.id), id: v.id };
  });
  const foldMeta = (await be.admin(`users/${uid}/videos`)).map(x => JSON.parse(x.data.d)).find(x => x.id === fold.id);
  check('V15 with a video folder chosen, the recording is saved as a file there and also uploaded; where it sits in the folder is not sent', fold.picked && fold.state === 'ok' && /\.webm$|\.mp4$/.test(fold.v.file || '') && fold.v.cloud && be.r2.keys().includes(`u/${uid}/${fold.id}`) && foldMeta && !('file' in foldMeta), { fold, foldMeta: foldMeta && Object.keys(foldMeta) });

  // ---------- 8. 刪掉：這台的、雲端的檔案和資料都刪掉，另一台也跟著刪 ----------
  await A2.ev(async () => { await cloudSync(); await __vsettle(); });
  const gone = await A2.ev(async id => { await deleteVideo(id); await __vsettle(); return { has: S.videos.has(id) }; }, up.id);
  const goneMeta = await be.admin(`users/${uid}/videos/${up.id}`), gone2 = await be.admin(`users/${uid}/owngone/videos_${up.id}`);
  const goneA = await A.ev(async id => { await cloudSync(); await __vsettle(); return { has: S.videos.has(id), blob: !!(await DB.get('blobs', id)), get: (await fetch('/api/videos/' + id)).status }; }, up.id);
  check('V16 deleting a video on one device removes it from the cloud bucket, the synced details, and the other device', !gone.has && !be.r2.keys().includes(`u/${uid}/${up.id}`) && goneMeta.length === 0 && gone2.length === 1 && !goneA.has && !goneA.blob && goneA.get === 404, { gone, goneA, keys: be.r2.keys() });

  // ---------- 9. 同一個瀏覽器換另一個帳號：看不到 ----------
  const left = be.r2.keys().filter(k => k.startsWith(`u/${uid}/`));
  const other = await A.ev(async ids => {
    await __signOut(); await __signIn('vid2', 'other@example.com', '阿別');
    const me = cloudMe(); const codes = []; for (const id of ids) codes.push((await fetch('/api/videos/' + id)).status);
    return { me, n: S.videos.size, codes, self: S.selfCheck, font: S.settings.fontScale };
  }, left.map(k => k.split('/')[2]));
  const otherMeta = await be.admin(`users/${other.me}/videos`);
  check('V17 another account in the same browser sees none of those videos (not listed, the cloud says "no such video"), nor the self-check or settings', other.me !== uid && left.length >= 2 && other.n === 0 && other.codes.every(c => c === 404) && other.self === null && other.font === 'l' && otherMeta.length === 0 && !be.r2.keys().some(k => k.startsWith(`u/${other.me}/`)), other);
  const back = await A.ev(async () => { await __signOut(); await __signIn('vid1', 'vid@example.com', '小影'); return { n: S.videos.size, self: S.selfCheck && S.selfCheck.kind }; });
  check('V18 back on the first account, its videos and self-check are there again', back.n === left.length && back.self === 'see', back);

  // ---------- 10. 文字和聲音筆記（D39）：文字筆記跟紀錄一起同步；聲音跟影片一樣傳到 R2（audio/…，只有本人），不算影片 ----------
  const nt = await A.ev(async () => {
    const ex = [...S.exercises.values()][0], prim = ex.primaryVideoId;
    const n = await addTextNote(ex, '膝蓋對準腳尖');
    const ac = new AudioContext(), dst = ac.createMediaStreamDestination(), osc = ac.createOscillator(); osc.connect(dst); osc.start();   // 不接喇叭：只錄進去
    const rec = new MediaRecorder(dst.stream), parts = []; rec.ondataavailable = e => parts.push(e.data); const done = new Promise(r => { rec.onstop = r; });
    rec.start(); await __t.sleep(700); rec.stop(); await done; osc.stop(); await ac.close();
    const v = await addVideo(ex, new Blob(parts, { type: (rec.mimeType || 'audio/webm').split(';')[0] }), { source: 'mic', durationSec: 1 });
    await __vsettle();
    return { note: n.id, voice: v.id, mime: v.mime, ex: ex.id, cloud: !!S.videos.get(v.id).cloud, prim: ex.primaryVideoId === prim, inVideos: videosOf(ex.id).some(x => x.id === v.id) };
  });
  const putV = srvA.seen.filter(x => x.method === 'PUT' && x.url === `/api/videos/${nt.voice}`), ntCloud = await be.admin(`users/${uid}/notes`);
  const nt2 = await A2.ev(async (nid, vid) => { await cloudSync(); await __vsettle(); const v = S.videos.get(vid); const src = v ? await videoUrl(vid) : null;
    const res = src ? await fetch(src) : null; return { note: S.notes.has(nid) ? S.notes.get(nid).text : null, voice: !!v && isVoice(v) && !!v.cloud, src, type: res && res.headers.get('content-type'), inVideos: !!v && videosOf(v.exerciseId).some(x => x.id === vid) }; }, nt.note, nt.voice);
  check('V19 a text note syncs to the cloud (as a note on that exercise) and shows on the other device; a voice note is uploaded to the same private place as videos with its audio type, plays from the cloud on the other device, and is not counted as a video nor made the main video',
    /^audio\//.test(nt.mime) && nt.cloud && nt.prim && !nt.inVideos && putV.length >= 1 && /^audio\//.test(putV[0].ctype) && be.r2.keys().includes(`u/${uid}/${nt.voice}`)
    && ntCloud.length === 1 && JSON.parse(ntCloud[0].data.d).text === '膝蓋對準腳尖' && JSON.parse(ntCloud[0].data.d).exerciseId === nt.ex
    && nt2.note === '膝蓋對準腳尖' && nt2.voice && nt2.src === `/api/videos/${nt.voice}` && /^audio\//.test(nt2.type || '') && !nt2.inVideos, { nt, put: putV.map(x => x.ctype), notes: ntCloud.length, nt2 });
  const errs = [...A.errs, ...A2.errs].filter(e => !/404|403|413|503|507|Failed to load resource/.test(e));
  check('VZ no unexpected page errors', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [A, A2]) await p.close();
  await srvA.close(); await srvA2.close(); await be.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
