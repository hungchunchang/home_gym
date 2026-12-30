// 影片資料夾：用瀏覽器自己的沙箱資料夾（OPFS）頂替「選擇資料夾」選到的資料夾；網頁用本機 http 伺服器開（沙箱資料夾在 file:// 不能用）
const path = require('path'); const { open, sleep } = require('./lib/cdp.js'); const { serve } = require('./lib/serve.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('run_fs');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
// 每次載入網頁前：準備假的「選擇資料夾」；window.__askMode 開著的時候，資料夾要按過「允許」才算允許
const PRE = `(() => {
  if (location.protocol !== 'http:') return;
  window.__pickName = 'A';
  window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(window.__pickName, { create: true });
  if (sessionStorage.getItem('askMode')) {
    let granted = false; window.__reqs = 0;
    FileSystemDirectoryHandle.prototype.queryPermission = async function () { return granted ? 'granted' : 'prompt'; };
    FileSystemDirectoryHandle.prototype.requestPermission = async function () { window.__reqs++; granted = true; return 'granted'; };
  }
  if (sessionStorage.getItem('noPicker')) Object.defineProperty(window, 'showDirectoryPicker', { value: undefined });
})();`;
const HELP = () => {
  window.__tree = async name => { let root; try { root = await (await navigator.storage.getDirectory()).getDirectoryHandle(name); } catch (e) { return null; }
    const out = []; const walk = async (d, pre) => { for await (const [n, hd] of d.entries()) { if (hd.kind === 'directory') { out.push(pre + n + '/'); await walk(hd, pre + n + '/'); } else out.push(pre + n + ':' + (await hd.getFile()).size); } }; await walk(root, ''); return out.sort(); };
  window.__data = async name => { try { const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(name); return JSON.parse(await (await (await root.getFileHandle('運動筆記資料.json')).getFile()).text()); } catch (e) { return null; } };
  window.__mkvid = async (exId, opt) => {
    const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = c.getContext('2d'); let n = 0;
    const t = setInterval(() => { g.fillStyle = n++ % 2 ? '#135' : '#531'; g.fillRect(0, 0, 160, 90); }, 40);
    const rec = new MediaRecorder(c.captureStream(15)); const parts = []; rec.ondataavailable = e => parts.push(e.data);
    const done = new Promise(r => { rec.onstop = r; }); rec.start(); await new Promise(r => setTimeout(r, 700)); rec.stop(); await done; clearInterval(t);   // 真的要錄一段時間（0.7 秒），才是一段放得出來的影片
    const blob = new Blob(parts, { type: rec.mimeType || 'video/webm' });
    return addVideo(S.exercises.get(exId), blob, { source: 'upload', durationSec: 1, ...(opt || {}) });
  };
  window.__blobs = () => DB.all('blobs').then(a => a.length);
  window.__fs = () => ({ state: vdir.state, name: vdir.h && vdir.h.name, files: [...S.videos.values()].map(v => v.file || null), n: S.videos.size });
  /* 換到某一頁：等那一頁真的畫出來（#main 裡換成新的東西）；本來就在那一頁的話不用等 */
  window.__nav = async hash => { const m = document.querySelector('#main'), old = m.firstElementChild; if (location.hash !== hash) { location.hash = hash; await __t.until(() => m.firstElementChild && m.firstElementChild !== old); } await __t.frames(); };
  window.__modal = async old => { await __t.until(() => __t.modal() && __t.modal() !== old); await __t.frames(); return __t.modal(); };   // 等（另一個）視窗打開
  /* 按了之後等網頁說「好了」（那一句跳出來，網頁也已經重畫好） */
  window.__done = async (fn, text, ms = 15000) => { const n0 = __toasts.length; await fn(); await __t.until(() => __toasts.slice(n0).includes(text), ms); await __t.frames(); };
  window.__settings = async () => { await __nav('#/settings'); await __t.sec('folder'); const card = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '影片資料夾');
    return { where: card.querySelector('#fs-where').textContent, btns: [...card.querySelectorAll('.set-b button')].map(b => b.textContent.trim()), saved: (card.querySelector('#fs-saved') || {}).textContent || null, text: card.textContent, note: (document.querySelector('#main .note-box') || {}).textContent || null }; };
  window.__home = async () => { await __nav('#/'); const p = [...document.querySelectorAll('.home p.muted.small')].map(x => x.textContent); return p; };
};
(async () => {
  const srv = await serve(SITE_DIR);
  const URL0 = srv.url + '/' + encodeURIComponent('運動筆記.html');
  const p = await open(URL0, 'fs', { pre: PRE, plans: 0 });   // 0：重新載入時不要等「至少三份課表」——中間清空過資料，那樣會白等 30 秒才放棄
  const { ev } = p;
  const help = () => ev(HELP);
  const plans3 = () => ev(() => __t.until(() => S.plans.size >= 3, 30000));   // 資料還在的時候：等三份課表都讀進來
  await help(); await plans3();
  const ids = await ev(() => { const plan = [...S.plans.values()].find(x => x.title === '測試課表：本週三個新動作'); return plan.sessions[0].items.slice(0, 3).map(i => i.exerciseId); });
  const names = await ev(ids => ids.map(id => S.exercises.get(id).name), ids);

  // ---------- F1 還沒選資料夾 ----------
  let st = await ev(() => __settings());
  let home = await ev(() => __home());
  check('F1 before choosing: settings show "videos are kept in the browser" with one button; the home page keeps its backup reminder (no folder wording on a web address)', st.where === '瀏覽器裡' && st.btns.join('|') === '選擇資料夾' && st.saved === null && /請定期匯出備份/.test(st.note) && !/不在這個資料夾裡/.test(st.note) && home.length === 1 && /存在瀏覽器的儲存區，還沒有備份過/.test(home[0]), { st, home });
  await ev(() => __settings()); await p.shot(path.join(OUT, 'fs-settings-none-1728.png'));

  // ---------- F2 選資料夾：瀏覽器裡的影片搬進去 ----------
  const v0 = await ev(async ids => { const a = await __mkvid(ids[0]), b = await __mkvid(ids[1]); return { a: a.id, b: b.id, sa: a.size, sb: b.size, blobs: await __blobs(), files: __fs().files }; }, ids);
  check('F2a without a folder, new videos go into the browser storage', v0.blobs === 2 && v0.files.every(f => f === null), v0);
  await ev(async () => { await __settings(); await __done(() => __t.click('選擇資料夾'), '影片改存在資料夾了'); });
  let fsS = await ev(() => __fs()), tree = await ev(() => __tree('A')), blobs = await ev(() => __blobs());
  st = await ev(() => __settings()); home = await ev(() => __home());
  const day = await ev(() => ymd());
  const okTree = t => t.filter(x => /\.webm:\d+$/.test(x));
  check('F2b after choosing: both videos are files in the folder (one sub-folder per exercise, named by date and time), nothing is left in the browser storage, and a copy of the records is there too', fsS.state === 'ok' && fsS.name === 'A' && fsS.files.every(f => f && f.endsWith('.webm')) && blobs === 0 && okTree(tree).length === 2 && tree.includes(names[0] + '/') && tree.includes(names[1] + '/') && okTree(tree).every(x => x.includes('/' + day + ' ')) && tree.some(x => x.startsWith('運動筆記資料.json:')) && tree.includes(`${fsS.files[0]}:${v0.sa}`), { fsS, tree, blobs });
  check('F2c settings now show the folder, two buttons and when the records were last copied; the home-page backup reminder is gone', st.where === '「A」資料夾' && st.btns.join('|') === '換一個資料夾|改回存在瀏覽器裡' && /^\d{4}\/\d+\/\d+ /.test(st.saved || '') && st.note === null && home.length === 0 && (await ev(() => __toasts.includes('影片改存在資料夾了'))), { st, home });
  await ev(() => __settings()); await p.shot(path.join(OUT, 'fs-settings-ok-1728.png'));

  // ---------- F3 播放 ----------
  let play = await ev(async (id, exId) => { const u = await videoUrl(id); const size = u ? (await (await fetch(u)).blob()).size : -1; exTabNext = 'notes'; location.hash = '#/exercise/' + exId; await __t.until(() => { const v = document.querySelector('#main video.vp-video'); return v && (v.readyState >= 1 || v.error); }, 8000); const v = document.querySelector('#main video.vp-video'); return { size, want: S.videos.get(id).size, src: v ? v.getAttribute('src').slice(0, 5) : null, ready: v ? v.readyState : -1, err: v && v.error ? v.error.message : null }; }, v0.a, ids[0]);
  check('F3 a video kept in the folder plays (the page reads the file from the folder)', play.size === play.want && play.src === 'blob:' && play.ready >= 1 && !play.err, play);

  // ---------- F4 有資料夾時錄新的 ----------
  const v1 = await ev(async id => { const at = new Date().toISOString(); const a = await __mkvid(id, { recordedAt: at }), b = await __mkvid(id, { recordedAt: at }); return { a: a.file, b: b.file, ida: a.id, idb: b.id, blobs: await __blobs() }; }, ids[2]);
  tree = await ev(() => __tree('A'));
  check('F4 with a folder, a new video is written straight into it; two in the same minute get -2', v1.blobs === 0 && v1.a.startsWith(names[2] + '/') && v1.b === v1.a.replace('.webm', '-2.webm') && okTree(tree).length === 4, { v1, tree });

  // ---------- F5 紀錄自動存一份 ----------
  const logId = await ev(async () => { const plan = [...S.plans.values()].find(x => x.title === '測試課表：本週三個新動作'); const log = await addPastLog(plan, plan.sessions[0], ymd()); return log.id; });
  const d0 = await ev(() => __data('A').then(d => ({ logs: d.logs.map(l => l.id), at: d.exportedAt })));
  for (let i = 0; i < 100 && !(await ev(id => __data('A').then(d => !!d && d.logs.some(l => l.id === id)), logId)); i++) await sleep(100);   // 網頁自己過 2.5 秒才存一份到資料夾：存好就往下
  const d1 = await ev(() => __data('A').then(d => ({ logs: d.logs.map(l => l.id), vids: d.videos.map(v => v.id), files: d.videos.map(v => v.file), at: d.exportedAt, device: d.device, schema: d.schema, plans: d.plans.length, saved: vdir.savedAt })));
  check('F5 a new training record reaches the copy in the folder by itself a few seconds later (no download, no button)', !d0.logs.includes(logId) && d1.logs.includes(logId) && d1.vids.length === 4 && d1.files.every(Boolean) && d1.plans === 3 && d1.schema === 'exercise-notes-backup/v1' && /^dev_/.test(d1.device) && d1.saved === d1.at && d1.at > d0.at, { d0, d1 });
  const d2 = await ev(async () => { await vdirSave(); return (await __data('A')).exportedAt; });
  check('F5b nothing changed → the copy is not rewritten', d2 === d1.at, { d2, was: d1.at });

  // ---------- F6 刪除 ----------
  await ev(async id => { await deleteVideo(id); await vdirSave(); }, v1.idb);
  tree = await ev(() => __tree('A')); let dat = await ev(() => __data('A').then(d => d.videos.map(v => v.id)));
  check('F6 deleting a video removes its file from the folder and from the copy of the records', !tree.some(x => x.startsWith(v1.b + ':')) && okTree(tree).length === 3 && !dat.includes(v1.idb) && dat.length === 3, { tree, dat });
  await ev(async id => { await deleteVideo(id); await vdirSave(); }, v1.ida);
  tree = await ev(() => __tree('A'));
  check('F6b when the last video of an exercise is deleted, its empty sub-folder goes too', !tree.includes(names[2] + '/') && okTree(tree).length === 2, tree);

  // ---------- F6c 直接開始、還沒選名稱的動作錄的 ----------
  await ev(async () => {
    const at = nowISO(), log = { id: 'log_uk', planId: null, planTitle: '', sessionId: null, sessionTitle: '', date: ymd(), startedAt: at, endedAt: at, status: 'done', free: true, cursor: 0, startMode: 'auto', by: 'auto',
      items: [{ exerciseId: 'free-unknown', name: '未辨識的動作 1', unnamed: 1, bodyParts: [], planned: null, startedAt: at, endedAt: at, videoIds: [], note: '', skipped: false, confirmed: true, sets: [{ reps: 8, weightKg: null, durationSec: null, doneAt: at }] }] };
    S.logs.set(log.id, log); await persist('logs', log); });
  const uv = await ev(async () => { const v = await addVideo(UNK_DIR, new Blob([new Uint8Array(3000)], { type: 'video/webm' }), { source: 'camera', durationSec: 1, logId: 'log_uk' }); S.logs.get('log_uk').items[0].videoIds.push(v.id); await persist('logs', S.logs.get('log_uk')); await vdirSave();
    const got = { id: v.id, file: v.file, tree: await __tree('A') };
    await DB.del('videos', v.id); S.videos.delete(v.id);   // 像另一個瀏覽器：紀錄有同步過來，影片還不認得
    got.gone = !S.videos.has(v.id); await vdirSync(); got.back = !!S.videos.get(v.id) && S.videos.get(v.id).file === v.file;
    await deleteVideo(v.id); await DB.del('logs', 'log_uk'); S.logs.delete('log_uk'); await vdirSave(); got.after = await __tree('A'); return got; });
  check('F6c a recording of an exercise without a name yet goes into its own sub-folder "還沒有名稱的動作"; another browser that has the record finds it there', uv.file.startsWith('還沒有名稱的動作/') && uv.tree.some(x => x === uv.file + ':3000') && uv.gone && uv.back && !uv.after.some(x => x.startsWith('還沒有名稱的動作')), uv);

  // ---------- F7 重新打開網頁 ----------
  await p.reload(); await help(); await plans3();
  fsS = await ev(() => __fs());
  play = await ev(async id => { const u = await videoUrl(id); return u ? (await (await fetch(u)).blob()).size : -1; }, v0.b);
  check('F7 after reopening the page the folder is still connected and the videos still play', fsS.state === 'ok' && fsS.name === 'A' && fsS.n === 2 && play === v0.sb, { fsS, play });

  // ---------- F8 要再按一次「允許」的情況 ----------
  await ev(() => sessionStorage.setItem('askMode', '1')); await p.reload(); await help(); await plans3();
  fsS = await ev(() => __fs()); home = await ev(() => __home()); st = await ev(() => __settings());
  check('F8a permission not yet given this time: the home page says so with an "allow" link, and settings show an "allow" button (nothing is asked without a click)', fsS.state === 'ask' && home.length === 1 && home[0] === '影片資料夾還沒允許讀取。 允許' && st.btns.join('|') === '允許' && /還沒允許讀取/.test(st.text) && (await ev(() => window.__reqs)) === 0, { fsS, home, st });
  await p.shot(path.join(OUT, 'fs-settings-ask-1728.png'));
  const pend = await ev(async (id, exId) => { const m = await __mkvid(id); exTabNext = 'notes'; location.hash = '#/exercise/' + exId; await __t.until(() => { const s = document.querySelector('#main .vp-stage'); return s && (s.querySelector('video') || /還沒允許/.test(s.textContent)); }); await __t.frames(); const stage = document.querySelector('#main .vp-stage'); return { file: m.file || null, id: m.id, blobs: await __blobs(), stage: stage.textContent, btn: !!__t.find('允許', stage), video: !!stage.querySelector('video') }; }, ids[2], ids[0]);
  check('F8b meanwhile a new video is kept in the browser storage, and a video that lives in the folder shows "not allowed yet" with an "allow" button in its place', pend.file === null && pend.blobs === 1 && pend.stage.includes('還沒允許讀取影片資料夾') && pend.btn && !pend.video, pend);
  await p.shot(path.join(OUT, 'fs-video-ask-1728.png'));
  await ev(async id => { await __t.click('允許', document.querySelector('#main .vp-stage')); await __t.until(() => vdir.state === 'ok' && !vdir.busy && S.videos.get(id).file && document.querySelector('#main .vp-stage video'), 8000); await __t.frames(); }, pend.id);
  const after = await ev(async id => { const stage = document.querySelector('#main .vp-stage'), v = stage.querySelector('video'); return { state: vdir.state, video: !!v, src: v ? v.getAttribute('src').slice(0, 5) : null, file: S.videos.get(id).file || null, blobs: await __blobs(), reqs: window.__reqs }; }, pend.id);
  tree = await ev(() => __tree('A'));
  check('F8c pressing "allow" puts the video back in place right there (no page reload), and the video that was waiting in the browser moves into the folder', after.state === 'ok' && after.video && after.src === 'blob:' && after.file && after.blobs === 0 && after.reqs === 1 && okTree(tree).length === 3, { after, tree });
  await ev(() => sessionStorage.removeItem('askMode')); await p.reload(); await help(); await plans3();

  // ---------- F9 完整備份 ----------
  const zip = await ev(async () => { const got = []; const d0 = window.downloadBlob; window.downloadBlob = (b, n) => got.push([b, n]); await exportBackup(null); window.downloadBlob = d0;
    const z = await readZip(got[0][0]); const data = JSON.parse(await (await z.get('data.json')).text()); window.__zip = got[0][0];
    return { name: got[0][1], vids: z.names.filter(n => n.startsWith('videos/')).length, sizes: await Promise.all(data.videos.map(async v => (await z.get(z.names.find(n => n.startsWith('videos/' + v.id + '.')))).size === v.size)), n: data.videos.length }; });
  check('F9 the full backup still contains the videos (read from the folder)', zip.vids === 3 && zip.n === 3 && zip.sizes.every(Boolean), zip);

  // ---------- F10 寫不進資料夾 ----------
  const fb = await ev(async id => { const w0 = window.fsWrite; window.fsWrite = async () => { throw new Error('disk full'); }; const m = await __mkvid(id); window.fsWrite = w0; const file0 = m.file || null, t1 = await __tree('A'); const r = await vdirSync(); return { file0, toast: __t.lastToast(), blobs0: 1, moved: r.moved, file1: S.videos.get(m.id).file || null, blobs1: await __blobs(), id: m.id, stray: t1.filter(x => x.endsWith(':0')) }; }, ids[1]);
  check('F10 if the folder cannot be written, the video is kept in the browser instead (with a message, and no empty file left behind) and moves in at the next tidy-up', fb.file0 === null && /先存在瀏覽器裡/.test(fb.toast) && fb.moved === 1 && fb.file1 && fb.blobs1 === 0 && fb.stray.length === 0, fb);
  await ev(async id => { await deleteVideo(id); await vdirSave(); }, fb.id);

  // ---------- F11 換一個資料夾 ----------
  const before = await ev(() => __fs().files.slice().sort());
  await ev(async () => { window.__pickName = 'B'; await __settings(); await __done(() => __t.click('換一個資料夾'), '已經換好資料夾'); });
  fsS = await ev(() => __fs()); const treeA = await ev(() => __tree('A')), treeB = await ev(() => __tree('B'));
  play = await ev(async id => { urlCache.clear(); const u = await videoUrl(id); return u ? (await (await fetch(u)).blob()).size : -1; }, v0.a);
  check('F11 changing folder moves the videos and the copy of the records to the new folder and leaves the old one empty', fsS.name === 'B' && JSON.stringify(fsS.files.slice().sort()) === JSON.stringify(before) && treeA.length === 0 && okTree(treeB).length === 3 && treeB.some(x => x.startsWith('運動筆記資料.json:')) && play === v0.sa, { fsS, treeA, treeB, play });

  // ---------- F12 另一個瀏覽器（或換了網址）接上同一個資料夾 ----------
  const snap = await ev(async id => { const d = await __data('B'); const fh = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('B')).getFileHandle('運動筆記資料.json'); const w = await fh.createWritable(); await w.write(JSON.stringify({ ...d, device: 'dev_other' })); await w.close();
    for (const st of ['exercises', 'plans', 'logs', 'videos', 'blobs', 'kv']) await DB.clear(st); return { logs: d.logs.length, vids: d.videos.length, has: d.logs.some(l => l.id === id) }; }, logId);
  await ev(() => { window.__noInbox = 1; }); await p.reload(); await help();
  let fresh = await ev(() => ({ ...__fs(), logs: S.logs.size, has: 0 }));
  await ev(async () => { window.__pickName = 'B'; await __settings(); await __t.click('選擇資料夾'); await __modal(); });
  let dlg = await ev(() => { const m = __t.modal(); return m ? { title: m.querySelector('h2, h3, .modal-title').textContent, text: m.querySelector('.modal-msg').textContent, btns: [...m.querySelectorAll('.modal-foot button, .modal-actions button, footer button')].map(b => b.textContent.trim()) } : null; });
  check('F12a a folder that already holds another browser\'s records: the page asks before doing anything (load / do not load / cancel)', fresh.state === 'none' && fresh.n === 0 && dlg && dlg.title === '資料夾裡已經有一份紀錄' && /課表 3 份、訓練紀錄 \d+ 筆、影片 3 段/.test(dlg.text) && dlg.btns.join('|') === '取消|不載入|載入', { fresh, dlg });
  await p.shot(path.join(OUT, 'fs-load-dialog-1728.png'));
  await ev(async () => { const m = document.querySelector('#main'), old = m.firstElementChild; await __t.click('取消', __t.modal()); await __t.until(() => m.firstElementChild !== old); await __t.frames(); });   // 取消：不說什麼，設定頁重畫
  let c = await ev(async () => ({ ...__fs(), dev: (await __data('B')).device }));
  check('F12b "cancel" connects nothing and leaves the folder as it was', c.state === 'none' && c.name === null && c.dev === 'dev_other', c);
  await ev(async () => { await __settings(); await __t.click('選擇資料夾'); await __done(async () => __t.click('載入', await __modal()), '影片改存在資料夾了'); });
  c = await ev(async (id, exId, vid) => { const u = await videoUrl(vid); return { ...__fs(), hasLog: S.logs.has(id), blobs: await __blobs(), prim: S.exercises.get(exId).primaryVideoId, play: u ? (await (await fetch(u)).blob()).size : -1, dev: (await __data('B')).device, mine: await deviceId() }; }, logId, ids[0], v0.a);
  check('F12c "load" brings the records in and links the videos that are already in the folder — nothing is copied into the browser, and the videos play', c.state === 'ok' && c.hasLog && c.n === 3 && c.files.every(Boolean) && c.blobs === 0 && c.prim === v0.a && c.play === v0.sa && c.dev === c.mine, c);
  treeB.length = 0; treeB.push(...await ev(() => __tree('B')));
  check('F12d no duplicate files were made in the folder', okTree(treeB).length === 3, treeB);

  // ---------- F13 從備份檔還原，資料夾裡本來就有的影片不會多一份 ----------
  const rs = await ev(async () => { const got = []; const d0 = window.downloadBlob; window.downloadBlob = (b, n) => got.push(b); await exportBackup(null); window.downloadBlob = d0; const r = await importBackup(new File([got[0]], 'b.zip')); return { r, ...__fs(), blobs: await __blobs(), tree: (await __tree('B')).filter(x => /\.webm:/.test(x)).length }; });
  check('F13 restoring a backup zip while the folder is connected does not duplicate videos that are already there', rs.r.videos === 3 && rs.r.missing === 0 && rs.n === 3 && rs.files.every(Boolean) && rs.blobs === 0 && rs.tree === 3, rs);

  // ---------- F14 改回存在瀏覽器裡 ----------
  await ev(async () => { await __settings(); await __t.click('改回存在瀏覽器裡'); await __modal(); });
  dlg = await ev(() => { const m = __t.modal(); return m ? m.textContent : null; });
  await ev(() => __done(() => __t.click('改回', __t.modal()), '影片改回存在瀏覽器裡了'));
  c = await ev(async vid => { urlCache.clear(); const u = await videoUrl(vid); return { ...__fs(), blobs: await __blobs(), tree: await __tree('B'), kv: !!(await DB.get('kv', 'videoDir')), play: u ? (await (await fetch(u)).blob()).size : -1 }; }, v0.a);
  st = await ev(() => __settings()); home = await ev(() => { S.settings.lastBackupAt = null; return __home(); });   // F13 剛匯出過備份，這裡當作沒備份過
  check('F14 "back to the browser" asks first, then moves every video back into the browser storage, empties the folder and forgets it; the backup reminder returns', /3 段影片會搬回瀏覽器/.test(dlg || '') && c.state === 'none' && c.n === 3 && c.files.every(f => f === null) && c.blobs === 3 && c.tree.length === 0 && !c.kv && c.play === v0.sa && st.where === '瀏覽器裡' && st.btns.join('|') === '選擇資料夾' && home.length === 1, { dlg, c, st, home });

  // ---------- F15 清除全部資料 ----------
  await ev(async () => { window.__pickName = 'C'; await __settings(); await __done(() => __t.click('選擇資料夾'), '影片改存在資料夾了'); });
  const treeC = await ev(() => __tree('C'));
  await ev(async () => { await __t.sec('wipe'); await __t.click('清除全部資料…'); await __modal(); });
  dlg = await ev(() => __t.modal().querySelector('.modal-msg').textContent);
  await ev(async () => { const m = __t.modal(); const i = m.querySelector('input'); i.value = '全部刪除'; await __done(() => __t.click('永久刪除', m), '已清除全部資料'); });
  c = await ev(async () => ({ ...__fs(), tree: await __tree('C'), kv: !!(await DB.get('kv', 'videoDir')), plans: S.plans.size }));
  check('F15 "clear everything" says the files in the folder go too, and then removes them', okTree(treeC).length === 3 && /影片資料夾裡的影片檔也會刪除/.test(dlg) && c.state === 'none' && c.n === 0 && c.tree.length === 0 && !c.kv, { dlg, c, treeC });

  // ---------- F16 不支援的瀏覽器 ----------
  await ev(() => sessionStorage.setItem('noPicker', '1')); await p.reload(); await help();
  st = await ev(() => __settings());
  const nv = await ev(async () => { if (!S.exercises.size) { await commitPlanImport(validatePlan(samplePlan())); await __t.frames(); } const id = [...S.exercises.keys()][0]; const m = await __mkvid(id); return { file: m.file || null, blobs: await __blobs(), ok: FS_OK }; });
  check('F16 in a browser without this feature: settings say so, there is no button, and videos are kept in the browser as before', st.btns.length === 0 && /這個瀏覽器不能指定資料夾。/.test(st.text) && st.where === '瀏覽器裡' && nv.ok === false && nv.file === null && nv.blobs === 1, { st, nv });
  await p.size(390, 844); await ev(() => sessionStorage.removeItem('noPicker')); await p.reload(); await help();
  st = await ev(async () => { await __settings(); const card = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '影片資料夾'); card.scrollIntoView(); return { overflow: __t.overflow() }; });
  await p.shot(path.join(OUT, 'fs-settings-390.png'));
  check('F17 phone width: the folder card does not overflow sideways', st.overflow <= 0, st);

  const errs = p.errs.filter(e => !/disk full/.test(e));   // 「disk full」是 F10 故意弄出來的
  check('FZ no page errors during the whole run', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await p.close(); srv.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
