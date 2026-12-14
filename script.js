/* ==================== 基础环境 ==================== */
/* 旧版 html 兼容：html 里还没有的元素返回空壳，避免整脚本中断 */
(function(){
  const realGet = document.getElementById.bind(document);
  const stub = function(){ return {
    style:{}, classList:{add(){},remove(){},toggle(){},contains(){return false}},
    addEventListener(){}, removeEventListener(){},
    textContent:'', innerHTML:'', value:'', checked:false,
    focus(){}, select(){}, setSelectionRange(){}, remove(){},
    appendChild(){}, removeChild(){}, querySelector(){return null}, querySelectorAll(){return []}
  }; };
  document.getElementById = function(id){ const el = realGet(id); return el || stub(); };
})();
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
let W, H;
function resize(){ W = cv.width = window.innerWidth; H = cv.height = window.innerHeight; }
window.addEventListener('resize', resize);
resize();

const PAD = 10;
/* 左右上角数值面板宽度：最大 160px 或屏宽 22%（取小） */
function panelW(){ return Math.min(160, W * 0.22); }
const PLANT_R = 22, DEF_R = 32, ZOMBIE_R = 32, BULLET_R = 7;
const ZOMBIE_SPEED = 0.05, BULLET_SPEED = 0.6, BITE_INTERVAL = 1000, MIN_ATTACK_GAP = 50;
const SUN_CAP = 15000;

let settings = { showDmgText:true, showHpBar:true, showDetails:true, showEffects:true, ultDirect:false };
const SETTING_LABELS = { showDmgText:'伤害飘字', showEffects:'特效', showHpBar:'头顶血条', showDetails:'面板' };
function refreshSettingBtns(){
  Object.keys(SETTING_LABELS).forEach(function(k){
    const btn = document.getElementById('set_'+k);
    if (btn) btn.textContent = SETTING_LABELS[k] + '：' + (settings[k] ? '开' : '关');
  });
  const ub = document.getElementById('set_ultDirect');
  if (ub){
    if (!boughtOnce.precision){
      ub.disabled = true;
      ub.textContent = '大招弹道：未解锁';
    } else {
      ub.disabled = false;
      ub.textContent = '大招弹道：' + (settings.ultDirect ? '直射' : '散射');
    }
  }
}
function toggleSetting(k){ settings[k] = !settings[k]; refreshSettingBtns(); }
function toggleUltDirect(){
  if (!boughtOnce.precision){ notify('需先购买「精确打击」词条解锁弹道切换。'); return; }
  settings.ultDirect = !settings.ultDirect;
  refreshSettingBtns();
}
function togglePanel(id){
  const p = document.getElementById(id);
  p.style.display = p.style.display === 'block' ? 'none' : 'block';
}

/* ===== 设置：全屏独立页，打开即暂停，返回恢复 ===== */
function openSettings(){
  const screen = document.getElementById('settingsScreen');
  if (!screen) return;
  refreshSettingBtns();
  screen.classList.add('show');
  paused = true;
}
function closeSettings(){
  const screen = document.getElementById('settingsScreen');
  if (screen) screen.classList.remove('show');
  paused = false;
  lastTime = performance.now();
}
function toggleStats(){
  const p = document.getElementById('statsPopup');
  p.style.display = p.style.display === 'block' ? 'none' : 'block';
}

/* ===== 通用确认弹窗（选人 / 退出阵营复用） ===== */
let _confirmCb = null;
function openConfirm(msg, onOk){
  const m = document.getElementById('confirmModal');
  if (!m){ if (onOk) onOk(); return; }
  document.getElementById('confirmMsg').textContent = msg;
  _confirmCb = onOk || null;
  m.style.display = 'flex';
}
function closeConfirm(){
  const m = document.getElementById('confirmModal');
  if (m) m.style.display = 'none';
  _confirmCb = null;
}
document.addEventListener('DOMContentLoaded', function(){
  refreshSettingBtns();
  const ok = document.getElementById('confirmOk');
  const cancel = document.getElementById('confirmCancel');
  if (ok) ok.onclick = function(){ const cb = _confirmCb; closeConfirm(); if (cb) cb(); };
  if (cancel) cancel.onclick = function(){ closeConfirm(); };
  /* 五档难度按钮绑定 */
  document.querySelectorAll('#difficultyRow .diff-btn').forEach(function(b){
    b.onclick = function(){ selectDifficulty(parseInt(b.getAttribute('data-d'), 10)); };
  });
  syncDifficultyUI();
});

/* ===== 轻提示：不用原生 alert，原生弹窗会强制退出全屏，且要手动点掉 ===== */
/* 注意：上面把 getElementById 改成了「找不到就返回空壳」，所以提示节点必须自己抱引用，
   不能靠 getElementById 去取，否则拿到空壳、挂到 body 上也不生效 */
let toastEl = null;
function notify(msg){
  if (!toastEl){
    toastEl = document.createElement('div');
    toastEl.id = 'toastMsg';
    toastEl.style.cssText = 'position:fixed;left:50%;top:11%;transform:translateX(-50%);' +
      'width:max-content;' +
      'background:rgba(16,20,16,.95);color:#fff;border:1px solid #4a8;border-radius:12px;' +
      'padding:10px 18px;font-size:18px;line-height:1.35;max-width:86vw;text-align:center;' +
      'z-index:9999;pointer-events:none;opacity:0;transition:opacity .18s;';
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.style.opacity = '1';
  clearTimeout(toastEl._t);
  toastEl._t = setTimeout(function(){ toastEl.style.opacity = '0'; }, 1700);
}

/* ===== 全屏：禁双击缩放，再点退出 ===== */
function toggleFullscreen(){
  if (document.fullscreenElement || document.webkitFullscreenElement){
    if (document.exitFullscreen) document.exitFullscreen();
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  } else {
    const el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen();
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  }
}
document.addEventListener('dblclick', function(e){ e.preventDefault(); }, { passive:false });

/* 「重新选择阵营」：先弹确认，再走原有 askExit 存档/退出流程 */
function confirmExitToMenu(){
  openConfirm('确定要放弃本局、重新选择阵营吗？', function(){ askExit(); });
}

/* ===== 僵尸词条选择（9 的倍数回合必选） ===== */
/* 敌方强化词条：只列还没选过的，选过的不再出现、不可重复；全选完不再弹窗 */
const ZOMBIE_BUFF_DEFS = [
  { id:'ghostBanner', name:'亡魂将旗', desc:'黑将军所有属性翻倍、所有成长翻倍：每 3 秒移速 +1.0、啃咬 ×4（封顶 100 万）。' },
  { id:'obsidianArmor', name:'黑曜石巨人词条', desc:'黑曜石巨人在场时，给全场僵尸额外 +1000 护甲。' },
  { id:'dodge', name:'闪避', desc:'10% 概率闪避本次攻击只受 1 血，闪避时回复 1000 血；选择该词条后闪避率升到 15%。' },
  { id:'rally', name:'整装待发', desc:'僵尸方铁豆基础伤害 ×5；机枪黑橄榄将军出场额外召 5 只机枪黑橄榄副将（不计出怪上限）；将军每次攻击 2% 概率放大招，向外散射 150 颗额外子弹，单次只触发一次、须释放完毕才能再触发，子弹数量与伤害只吃自身攻速倍率（封顶 10 倍）。' }
];
function openZombieBuffModal(){
  const box = document.getElementById('zombieBuffOptions');
  const m = document.getElementById('zombieBuffModal');
  if (!box || !m) return;
  const opts = ZOMBIE_BUFF_DEFS.filter(function(o){ return !zombieBuffs[o.id]; });
  if (opts.length === 0){ m.style.display = 'none'; return; }
  box.innerHTML = '';
  opts.forEach(function(o){
    const b = document.createElement('button');
    b.className = 'zbuff-btn';
    b.innerHTML = '<span class="zbuff-name">' + o.name + '</span>' + o.desc;
    b.onclick = function(){
      /* 仿选植物阵：先弹通用确认框。取消 → 确认框关闭、词条弹窗保持，可继续点别的词条；
         确定 → 才记录词条、关闭弹窗并进入下一轮。绝不在点词条时直接推进，避免误点卡死/连弹 */
      openConfirm('确定选择词条【' + o.name + '】？', function(){
        zombieBuffs[o.id] = true;
        zombieBuffPickedThisRound = true;
        m.style.display = 'none';
        advanceRound();
      });
    };
    box.appendChild(b);
  });
  m.style.display = 'flex';
}

/* ==================== 图鉴 ==================== */
/* 想加条目：在对应分类的 items 里加一行 { name:'名字', desc:['第一行','第二行'] } */
/* 注意：文字里不要出现英文引号，用中文「」代替 */
const CODEX = [
  {
    cat: '一、基础规则',
    items: [
      { name: '选人与开局', desc: [
        '· 主界面先选五档难度（普通/困难/炼狱/进化/诅咒），可选植物数 3/3/3/4/5。',
        '· 选人界面顶部可按名字搜索；点植物会先弹确认框，确定才加入/移除。',
        '· 初始积分 2000、初始阳光 2000，阳光上限 15000。'
      ]},
      { name: '回合结算与积分', desc: [
        '· 每回合胜利的基础积分：普通 1000 / 困难 2000 / 炼狱 3000 / 进化 4000（×1.5=6000）/ 诅咒 6000（×2=12000）。',
        '· 经济核心：奖励 ×2，并把等额积分同时加进阳光。',
        '· 积分暴涨：在基础奖励上再 +500%，第 10 轮后每轮 -10%，保底每轮 100。'
      ]},
      { name: '僵尸词条选择', desc: [
        '· 第 9 回合结束进下一轮前弹出，只列出还没选过的词条；选过的不再出现、不可重复。',
        '· 亡魂将旗：黑将军所有属性翻倍、成长翻倍（移速 +1.0/3 秒、啃咬 ×4）。',
        '· 黑曜石巨人词条：黑曜石巨人在场时，给全场僵尸额外 +1000 护甲。',
        '· 两个词条都选完后，本局不再弹出词条选择。'
      ]},
      { name: '植物词条最佳选择', desc: [
        '· 植物强化面板右侧有「保存最佳选择」「套用最佳选择」。',
        '· 保存会把当前选择存入本地；套用会一键选上并可直接进入下一回合。'
      ]},
      { name: '刷怪规则', desc: [
        '· 数量随波次增长：50 波前 min(10, 3 + 回合数/2)，50 波后向 20 封顶（min(20, 回合数×0.4 + 10)）；场上僵尸总数硬上限 20 只，不再限制同种数量。',
        '· 第 1~2 回合不会出现任何巨人。',
        '· 领袖出场：第 10 回合起逢 10 的倍数回合（10/20/30/40/50…）固定出，基础 1 只，每多 10 回合上限 +1、封顶 3 只，从领袖池（黑曜石领袖 / 机枪黑橄榄将军 / 金鸡游艇国王）随机抽；50 回合后每波 2% 概率另随机出 1~2 只，两套并行；前 50 波常规波不出领袖。',
        '· 第 10、20、30…回合额外刷 1 只黑将军，不占名额。'
      ]},
      { name: '加成公式', desc: [
        '· 攻速：每层 +30%（出手间隔连续除以 1.3）。',
        '· 力量：每层 +60%；樱桃系每层 +80%（全场最高）。',
        '· 血量：每层 +40%；生命扩容每层再 +100%（满 5 层 = 6 倍血）。',
        '· 基因重组：每层间隔 ÷1.15、伤害 ×1.2。'
      ]}
    ]
  },

  {
    cat: '难度梯度',
    items: [
      { name: '五档总览', desc: [
        '· 普通：血量成长 +20%/回合、群体护甲 5/回合、啃咬 +10%/回合、基础积分 1000、可选 3 株。',
        '· 困难：血量 +50%/回合、护甲 10/回合、啃咬 +20%/回合、积分 2000、可选 3 株。',
        '· 炼狱：血量 +100%/回合、护甲 20/回合、啃咬 +50%/回合、积分 3000、可选 3 株。',
        '· 进化：血量 +200%/回合、护甲 50/回合、啃咬 +100%/回合、积分 4000×1.5=6000、可选 4 株。',
        '· 诅咒：血量 +300%/回合、护甲 100/回合、啃咬 +200%/回合、积分 6000×2=12000、可选 5 株。'
      ]},
      { name: '成长公式', desc: [
        '· 血量：总血 = 基础 ×(1 + 血量成长 ×(回合-1))，线性叠加。',
        '· 群体护甲：每回合叠加 档位护甲值（5/10/20/50/100），随回合实时累积。',
        '· 啃咬：啃咬 = 基础 ×(1 + 啃咬成长 ×(回合-1))。'
      ]},
      { name: '开局底子加成（方案A，一次性）', desc: [
        '· 普通/困难：移速 ×1.1、伤害 ×1.2、血量 ×1.2，开局 spawn 时乘一次，不复利。',
        '· 炼狱/进化：移速 ×1.3、伤害 ×1.4、血量 ×1.6。',
        '· 诅咒：移速 ×1.5、伤害 ×1.8、血量 ×2.0。'
      ]},
      { name: '灰烬穿甲差异', desc: [
        '· 普通/困难/炼狱：坍缩黑洞的灰烬无视护甲，直击本体。',
        '· 进化/诅咒：灰烬先扣壳层与将军光环护甲，再扣本体，不再无视防具。'
      ]}
    ]
  },

  {
    cat: '二、普通植物',
    items: [
      { name: '毁灭机枪', desc: [
        '· 面板：300 血 / 2 秒一组 / 4 发 / 单发 400。',
        '· 大弹：每第 16 发变成超大弹，2500 × 力量，爆炸半径 100。',
        '· 代价：打完大弹清空当前弹组，强制休息 4 秒（战术充能减到 2 秒）。'
      ]},
      { name: '樱桃机枪', desc: [
        '· 面板：300 血 / 2 秒一组 / 4 发 / 单发 600，每发范围爆炸。',
        '· 爆炸半径 70，溅射伤害与本体相同，不衰减；力量成长 80%/层。'
      ]},
      { name: '魅惑机枪', desc: [
        '· 面板：300 血 / 1.5 秒一组 / 4 发 / 单发 800。',
        '· 每发命中 5% 概率把该僵尸变成我方魅惑僵尸（240 血 / 啃 50）。'
      ]},
      { name: '火焰机枪', desc: [
        '· 面板：300 血 / 1.5 秒一组 / 4 发。取消溅射 AOE，伤害类型改为灰烬（普通/困难/炼狱无视护甲）。',
        '· 每发 75% 紫火 3200、25% 黄火 800（吃自身力量与基因倍率）。',
        '· 黄火 / 紫火命中挂 1 秒火焰标记并 +1 层燃烧（最多 10 层、永久持续，被冰弹命中清空）。',
        '· 燃烧：每层受到伤害 +2%；目标处于红温时每层 ×10（同时持「百步穿杨 + 烈火燎原」两条词条时 ×40）。',
        '· 专属「紫焰倾泻」（30000，限 4 次）：每次紫火概率 +20%，买满 100%（不再射黄火）。'
      ]},
      { name: '赤焰机枪', desc: [
        '· 面板：300 血 / 2 秒一组 / 4 发 / 单发 250，红温弹可穿透 2 个僵尸。',
        '· 命中挂红温：受伤 ×1.6，死亡触发连环尸爆（2000 伤害）；红温会被冰弹清除。'
      ]},
      { name: '寒冰机枪', desc: [
        '· 面板：300 血 / 1.5 秒一组 / 4 发 / 单发 320。',
        '· 每发 +20 冰冻值，命中挂 5 秒减速；冻结中受伤 ×4，绝对零度 ×16。'
      ]},
      { name: '霜印冰蕊', desc: [
        '· 面板：300 血 / 0.8 秒一发 / 单发 150，冰系子弹（也吃自己挂的霜印）。',
        '· 命中主目标 +1 层霜印（12 秒），主目标周围 80px 内的敌人各 +1 层；目标处于冻结时再 +2 层并刷新时间。',
        '· 霜印：每层让该目标受到的冰系伤害 +15%，基础上限 6 层；只放大冰系伤害，物理/火焰/毒/灰烬不吃。',
        '· 死亡：全场敌人 +2 层霜印。',
        '· 专属「霜印无涯」（20000）：霜印层数不再有上限。',
        '· 专属「透骨霜寒」（20000）：每层冰系易伤 15% → 50%。'
      ]},
      { name: '超级冷寂毁灭菇', desc: [
        '· 面板：300 血 / 无普攻 / 不产阳光，种植也不消耗阳光；纯爆发 + 辅助。',
        '· 记录：本局开局起，场上所有冰系植物实际打出的伤害都会累加进记录值（即使它还没种下也记）；记录跨回合全额继承、无折损、无上限，死亡后记录保留，下一回合新长出的植株继续继承。',
        '· 触发：记录值 ≥10 万，且（僵尸进入自身约 60px 内 或 场上存在任意领袖）时锁定；锁定后蓄力 5 秒再爆发，蓄力期间植株被咬死也必定出手。不足 10 万就发呆。',
        '· 爆发：全屏灰烬 = 记录值 ×3，并附带该灰烬 ×20% 的真实伤害；灰烬可吃冰冻增伤；放完记录清零。',
        '· 联动：冷寂有「冰封千里」→ 灰烬伤害 +200%；有「悬冰百丈」→ 附带真伤 20% → 50%。',
        '· 优先索敌：锁定（血量 + 防具）最高的僵尸，并冰冻 1 秒。',
        '· 亡语：全屏灰烬 = 50 万 + 全场僵尸最大血量总和 ×50%；不吃冰冻增伤。',
        '· 专属「燃尽此身」（25000，限 10 次）：每次让冰系伤害计入记录值的效率 +10%（基础 100% → 买满 200%）。'
      ]},
      { name: '超级冷寂寒冰菇', desc: [
        '· 面板：300 血 / 1 秒一发 / 单发 600；索敌半径 260，溅射半径 75，溅射同伤害并挂寒冷。',
        '· 直击冻结 2 秒；每次命中（含溅射）+30 冻结值，并挂 5 秒减速。',
        '· 冰系结算吃「绝对零度」：冻结中 ×4 → ×16；偶数次冰冻引爆半径 100 内 5000 × 力量真伤。',
        '· 每 50 次攻击：寒冰毁灭菇爆发——全场 18000 灰烬伤害 + 全场冻结 3 秒。',
        '· 每 10 次攻击叠 1 层极寒之力（无上限）。',
        '· 极寒之力：每层伤害 +8%。',
        '· 前 200 层：每层攻速 +5%、溅射范围 +5%。',
        '· 每 10 层：溅射冻结值 +5。层数/加成显示在左侧面板。',
        '· 死亡：全场冻结 3 秒 + 36000 灰烬伤害（吃力量与极寒加伤）。',
        '· 专属「悬冰百丈」（20000）：购买立即 +100 层极寒之力（起手多 100 层）。',
        '· 专属「冰封千里」（25000）：索敌半径 260 → 全屏。'
      ]},
      { name: '毒机枪', desc: [
        '· 面板：300 血 / 1.5 秒一组 / 4 发 / 单发 720。',
        '· 每次命中 +1 层蒜毒（基础上限 30 层）。满 5 层进入中毒：每秒 20 × 当前蒜毒层数，吃场上力量加成最高的那株毒系植物的力量，走普通结算（吃敌方减伤/护甲）。',
        '· 蒜毒满 30 层后，每只僵尸单独计受击：每再受击 20 次召唤一个毒瘴，召完该僵尸计数清零；余烬弹追加的 400 × 层数不计入受击。',
        '· 毒瘴：初始 1 层、半径 50px，每多 1 层 +5px（上限 400px）；每 1.5 秒结算一次，伤害 = 30 × 层数 + 0.8 × 场上毒系单发伤害最高者的伤害；目标带余烬再 ×1.2；范围内没有僵尸立即消失。',
        '· 毒瘴最多同时 2 个：满 2 个时新瘴并入最近的一个（层数不变、半径 +50）；距已有毒瘴 120px 内则并入（层数不变、半径 +20）。'
      ]},
      { name: '坍缩玉米投手', desc: [
        '· 面板：300 血 / 2.5 秒一发 / 单发 200。',
        '· 75% 黄油：无壳非巨人非首领当前血量 ×0.7；25% 生成黑洞。'
      ]},
      { name: '蚀心瘴草', desc: [
        '· 面板：300 血 / 2 秒一组 / 3 发 / 单发 300。',
        '· 瘴珠（普通小弹）：命中挂 1 层瘴；带瘴敌人下次被本植物打中立即毒爆（半径 50，1000 + 10×基础攻，吃力量），随后瘴清空；只有瘴珠能挂瘴。',
        '· 瘴魄（20% 大型毒弹）：挂 1 层蚀心瘴记，并 100% 给 1 层瘴印。',
        '· 蚀心瘴记：每秒流失 1% 最大生命/层（上限 10 层 = 10%），非真伤、吃减伤。',
        '· 瘴印：本植物任意命中 7.5% 叠 1 层（上限 3）；满层清除，造成 2000 + 5% 最大生命真伤（2000 吃力量），之后按概率互斥回叠。',
        '· 所有伤害都归蚀心瘴草，吃它自己的力量加成并进伤害统计。'
      ]},
      { name: '卷涡弩炮', desc: [
        '· 面板：300 血 / 3 秒一组 / 每组 1 发 / 单发 500，最多穿透 3 个僵尸。',
        '· 普攻命中后原地生成螺旋：每 0.02 秒一次单次 100，持续 2 秒，半径 40，最多同时存在 5 个。',
        '· 专属「狂澜万丈」（30000）：螺旋频率翻倍（0.02→0.01 秒一跳），单跳伤害 100→500。',
        '· 专属「千涡穿阵」（30000）：本体攻击间隔 -50%（3 秒→1.5 秒），每次出手 50% 概率二连发，子弹穿透上限 3→无限制。',
        '· 无大招。'
      ]},
      { name: '铁豆机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 4 发 / 单发 800，普通机枪开火模板。',
        '· 新特性「击退」：基础 5% 概率把命中的非免疫僵尸沿子弹方向往后推 10px（不直接击杀）；被推出屏幕的僵尸直接抹除、不参与死亡结算；领袖默认免疫击退。',
        '· 铁豆为灰银色（#b8bcc4）；场上存在铁豆机枪射手或铁豆超级机枪射手时，商店才刷出专属词条「重击」。'
      ]}
    ]
  },

  {
    cat: '三、超级机枪（可开大招）',
    items: [
      { name: '大招通用规则', desc: [
        '· 每次开火有概率触发，持续 6 秒；大招射速 25 发/秒 × 攻速，触发瞬间回满一次血。',
        '· 大招期间完全无敌、不受任何伤害（大招持续多久就无敌多久），但仍会被黑将军转化。',
        '· 基础概率 2%，机枪本色每层 +5%；大哥荣耀概率 +23%，全部伤害 ×3。'
      ]},
      { name: '超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 800。',
        '· 大招子弹随机四选一：普通 / 魅惑 / 火焰 / 寒冰。'
      ]},
      { name: '寒冰超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 160，每发带冰冻；大招连发冰弹。'
      ]},
      { name: '樱桃超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 600 范围爆炸；大招连发樱桃弹。'
      ]},
      { name: '毁灭超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 400 大弹；每 8 发追加一颗 2500 大弹。'
      ]},
      { name: '赤焰超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 400 红温弹；大招连发红温弹，继承红温穿透。'
      ]},
      { name: '蒜毒超级机枪', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 180，每次命中 +1 层蒜毒（与毒机枪同一套层数/中毒/毒瘴规则）。',
        '· 大招连发毒弹，同样叠层、同样计受击。'
      ]},
      { name: '魅惑超级机枪', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 400，保留魅惑机制；大招连发魅惑弹（ult_charm）。'
      ]},
      { name: '火焰超级机枪', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发。取消溅射 AOE，伤害类型改为灰烬。',
        '· 每发 25% 紫火 3600、75% 黄火 1200；大招连发火焰弹（ult_fire）。',
        '· 命中同样 +1 层燃烧；「紫焰倾泻」对本植物同样生效（4 次买满 → 100% 紫火）。'
      ]},
      { name: '铁豆超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 800，超级机枪模板、带大招体系；大招连发铁豆。',
        '· 新特性「击退」：基础 5% 概率把命中的非免疫僵尸沿子弹方向往后推 10px（不直接击杀）；被推出屏幕的僵尸直接抹除、不参与死亡结算；领袖默认免疫击退。',
        '· 铁豆为灰银色（#b8bcc4）。'
      ]}
    ]
  },

  {
    cat: '三·五、融合究极植物',
    items: [
      { name: '究极毁灭机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 4 发 / 单发 800（毁灭机枪 400 的两倍）。',
        '· 大毁灭菇子弹：每第 16 发（第 4 组末发）替换成一颗 5000 大弹（毁灭机枪大弹 2500 的两倍），溅射半径 100（爆裂弹头 ×1.5=150），溅射伤害与子弹相同。',
        '· 代价：打完大弹清空当前弹组并休息 4 秒（战术充能减到 2 秒）。',
        '· 余烬弹：命中挂 3 秒余烬标记——寒冷目标本次 ×4（绝对零度 ×16）并追加冻结 1 秒；红温目标本次伤害改成等量红温爆炸（半径 100，不伤主目标）；带蒜毒目标追加 400 × 蒜毒层数。',
        '· 余烬标记期间：寒冷减速再 +10%（0.75→0.725）、红温增伤 1.6→1.7、毒瘴伤害 +20%。',
        '· 对护甲层伤害 ×1.5（替代「穿透二类防具」）。',
        '· 专属「枕戈待旦」（10000）：打完大弹不休息，继续下一组。',
        '· 专属「核能威慑」（10000）：大弹提前到每第 4 发一颗。'
      ]}
    ]
  },

  {
    cat: '四、防御与特殊植物',
    items: [
      { name: '黑曜石坚果', desc: ['· 24000 血，每次受击最多吃 1000；每 15 秒回 1500 + 最大血量 10%。'] },
      { name: '玄钢坚果', desc: ['· 16000 血，每次受击最多吃 1000；每 15 秒回 1500；被啃时反伤 10% × 力量层。'] },
      { name: '曜辰坚果（金蛋）', desc: [
        '· 20000 血，限伤 1000，不会被一口秒杀；护盾叠加显示在血条下方。',
        '· 护盾减少一半时触发回溯：回滚到最近 4 秒前的血量 + 护盾快照，触发后进 10 秒冷却。',
        '· 开洞瞬间获得 16000 护盾；黑洞生成在正前方朝僵尸一侧，可吸收僵尸方子弹，坍缩伤害吃召唤植物的力量加成。'
      ]},
      { name: '玄钢地刺', desc: ['· 8000 血，限伤 50；只被砸击型（巨人这类）打到，普通啃咬与子弹打不到；每 0.5 秒对同格僵尸造成 2 次 600 × 力量；离开本格挂 4 秒流血。'] },
      { name: '堡垒坚果', desc: ['· 64000 血，无任何限伤，纯肉盾防御，无额外机制。'] },
      { name: '黑曜石堡垒坚果', desc: ['· 96000 血，限伤 800；每 15 秒回最大血量 10% + 2500。', '· 受击记录敌方打出的原始伤害（过限伤/减伤之前），下次受击先把记录值反弹出去再记录本次新值；无词条时记录值÷场上僵尸总数平分给全屏僵尸，吃红温全局加伤，非真实伤害、过敌方减伤。'] },
      { name: '太阳神', desc: [
        '· 面板：300 血 / 2 秒一组 / 5 发 / 单发 300；每 30 发（人造太阳 15 发）召唤太阳球 15 秒。',
        '· 太阳在场每秒 +150 阳光；太阳每次命中僵尸 +200 阳光。',
        '· 阳光 ≤15000 只加不扣；超过 15000 时太阳伤害 ×2，并扣 250 阳光/秒。',
        '· 太阳球每 0.5 秒真伤 100 + 400 × 太阳神数量；金光 ×2，人造太阳 ×4。'
      ]},
      { name: '月亮神', desc: [
        '· 面板：300 血 / 2 秒一组 / 5 发 / 单发 150；每 30 发召唤月亮球 15 秒。',
        '· 每秒全场回血：基础 4000，并吃 50% 植物力量（力量每层 +60%，这里只取一半）；金光 ×2、人造太阳 ×3、场上有太阳 ×2、半血植物 ×3；最后每株再加“全场植物最大血量总和 ×1%”。'
      ]},
      { name: '超级魅惑菇', desc: [
        '· 召唤系植物（非射手）：每 8 秒从菇所在位置召唤一波，每波随机 3~9 只，可重复召唤、无上限；召唤间隔与开火间隔同一套倍率（速度词条 + 基因攻速 1.15^层），最快封顶 2 秒一波，不会越点越快。',
        '· 召唤单位半径 10，朝僵尸方移动作战，没有存在时间、活到被打死；血量 = 同模型敌方僵尸的 1/10 并随回合成长，吃超级魅惑菇的力量加成，特性同原僵尸阵营。',
        '· 召唤池加权：黑橄榄僵尸 25%、黑橄榄高坚果 20%、自爆小丑僵尸 20%、黑机枪橄榄僵尸 20%、红眼巨人 15%；领袖、副将不进池；不可融合。'
      ]}
    ]
  },

  {
    cat: '五、商店通用词条',
    items: [
      { name: '破甲穿击　10000（限 3 层）', desc: ['· 每层无视 10% 护甲，满 3 层 30%；伤害 ×(1+30%) 后再扣壳。'] },
      { name: '致命一击　15000（限 1 次）', desc: ['· 每发 20% 概率暴击 ×2；对真伤、尸爆、毒瘴无效。'] },
      { name: '荆棘护甲　12000（限 1 次）', desc: ['· 被啃咬反弹本次伤害 50% 真伤，无视护甲；黑将军啃防御植物同样生效。'] },
      { name: '战术充能　10000（限 1 次）', desc: ['· 大招后强制休息 4000→2000ms；开局 1.5 秒金身；大弹休息 4→2 秒。'] },
      { name: '生命扩容　20000（限 5 层）', desc: ['· 每层 +100% 血量，满 5 层 = 6 倍血。'] },
      { name: '经济核心　15000（限 1 次）', desc: ['· 回合积分奖励翻倍，并把等额积分加到阳光。'] },
      { name: '破冰者　8000（限 2 层）', desc: ['· 定身 4→6 秒；每层冰冻阈值 -100，满 2 层阈值锁 80。'] },
      { name: '爆裂弹头　12000（限 1 次）', desc: ['· 所有爆炸半径 ×1.5，溅射不再衰减。'] },
      { name: '基因重组　10000（限 2 层）', desc: ['· 每层间隔 ÷1.15、伤害 ×1.2。'] },
      { name: '死神之镰　50000（限 1 次）', desc: ['· 本体血量 ≤10% 直接斩杀；黑将军免疫。'] },
      { name: '精确打击　25000（限 1 次）', desc: ['· 购买后在设置里解锁「大招弹道」切换：散射（默认，±10° 随机发散）/ 直射（整束直瞄最近僵尸，子弹数量与散射一致，只改角度不增减发数）；普通子弹仍各打各的。'] },
      { name: '魅惑精通　8000（限 10 层）', desc: ['· 魅惑召唤基础概率 5%，每层 +5%，封顶 50%；对魅惑机枪与魅惑超级机枪的召唤同时生效。'] },
      { name: '积分暴涨　2000（前 5 轮随机）', desc: ['· 每回合积分 +500%，第 10 轮后每轮 -10%，保底每轮 100。'] },
      { name: '冰萃火炼　25000', desc: ['· 黑曜石坚果、玄钢坚果、玄钢地刺、黑曜石堡垒坚果受到的伤害全部 ÷2。'] },
      { name: '百步穿杨　25000', desc: [
        '· 赤焰类子弹无限穿透：撞到僵尸就打、子弹不消失，一路穿到底。',
        '· 死亡红温连环尸爆伤害 ×20（2000 → 40000）。',
        '· 火焰类子弹（含紫火/黄火）命中也会附加红温。'
      ]},
      { name: '烈火燎原　30000', desc: [
        '· 任意攻击命中红温僵尸，立刻原地触发一次同款红温爆炸（半径 50，不伤主目标）。',
        '· 红温增伤 60% → 660%（受伤 ×1.6 → ×6.6，带余烬 ×6.7）。'
      ]},
      { name: '连锁玄营　25000', desc: ['· 黑曜石堡垒坚果反伤不再平均分摊，每个僵尸都吃完整记录值；先叠红温等全局加伤，最后 ×2；非真实伤害、过敌方减伤。'] },
      { name: '商店刷新', desc: ['· 商店第 9 轮结束后首次开放，之后每 10 轮（20/30/40…）开放；可花 1000 积分刷新一批在售通用商品。'] }
    ]
  },

  {
    cat: '六、专属词条',
    items: [
      { name: '机枪本色　500（10 层）', desc: ['· 任意超级机枪可用，每层大招概率 +5%。'] },
      { name: '气温骤降　500（10 层）', desc: ['· 寒冰超级专属：每层冰冻阈值 -15，共 10 层。'] },
      { name: '绝对零度　20000', desc: ['· 寒冰超级专属：冻结中冰伤 ×16（无则 ×4）；偶数次冰冻引爆半径 100 内 5000 × 力量真伤。'] },
      { name: '爆炸轰鸣　15000（4 层）', desc: ['· 毁灭超级专属，每层大弹间隔 -2，满 4 层每发都是大弹。'] },
      { name: '力大砖飞　30000', desc: ['· 樱桃系爆炸伤害 ×4。'] },
      { name: '大哥荣耀　25000', desc: ['· 超级机枪射手、赤焰超级可用；大招概率 +23%，伤害全部 ×3。'] },
      { name: '人造太阳　15000', desc: ['· 太阳/月亮召唤需求 30→15 发；太阳伤害 ×4、月亮回血 ×3。'] },
      { name: '金光闪闪　20000', desc: ['· 太阳伤害 ×2、月亮回血 ×2，可与人造太阳叠加。'] },
      { name: '玉米·无尽贪婪　15000', desc: ['· 坍缩玉米投手专属：黑洞转化率 120%。'] },
      { name: '玉米·万劫不复　15000', desc: ['· 坍缩玉米投手专属：黑洞寿命 ×1.5、每存在 1 秒爆炸伤害 +4%、吸附半径 +25。'] },
      { name: '金蛋·无尽贪婪　15000', desc: ['· 曜辰坚果专属：黑洞按造成伤害 50% 回盾（上限 50000）；开洞期间减伤 33%。'] },
      { name: '金蛋·万劫不复　15000', desc: ['· 曜辰坚果专属：黑洞每存在 1 秒爆炸伤害 +6%、护盾吸收效率 ×1.25、黑洞寿命 4500→3375。'] },
      { name: '焚心蚀骨（蚀心瘴草）', desc: [
        '· 瘴记每层每秒流失从 1% 提到 3%（上限 10 层 = 30% 最大生命）。',
        '· 新增禁疗：带瘴记的敌人无法回血；一旦尝试回血，按本次回血量 ×10% 转真伤反噬。'
      ]},
      { name: '印落瘴爆（蚀心瘴草）', desc: [
        '· 瘴印叠层概率 7.5%→20%（仅本植物自身命中），上限降为 2 层。',
        '· 满层爆发：4000 + 10% 最大生命真伤（4000 吃力量）；触发后互斥回叠 20% 叠 6 / 30% 叠 5 / 50% 叠 4。',
        '· 超限连续引爆：6 层爆 3 次、5 层爆 2 次余 1、4 层爆 2 次；附带攻速 +100%（2 秒一组 → 1 秒一组）。'
      ]},
      { name: '重击　10000（限 10 次）', desc: [
        '· 仅当场上存在铁豆机枪射手或铁豆超级机枪射手时才在商店刷出。',
        '· 每次购买击退概率 +5%（基础 5% + 层数 ×5%），封顶 50%；击退把命中的非免疫僵尸往后推 10px，推出屏幕才抹除。'
      ]},
      { name: '枕戈待旦　10000（究极毁灭机枪射手）', desc: [
        '· 大毁灭菇子弹打完后不再清空弹组、不再休息 4 秒，直接继续下一组。'
      ]},
      { name: '核能威慑　10000（究极毁灭机枪射手）', desc: [
        '· 大弹从每第 16 发提前到每第 4 发；与枕戈待旦同时购买时，4 发一组 = 每组末发都是 5000 大弹。'
      ]},
      { name: '悬冰百丈　20000（超级冷寂寒冰菇）', desc: [
        '· 购买瞬间极寒之力 +100 层：伤害 +800%，攻速 +500%，溅射范围 +500%（75→450px）。'
      ]},
      { name: '冰封千里　25000（超级冷寂寒冰菇）', desc: [
        '· 索敌半径 260px 改为全屏，能看到就冻到。'
      ]},
      { name: '狂澜万丈　30000（卷涡弩炮）', desc: [
        '· 命中生成的螺旋：每 0.02 秒一跳 → 每 0.01 秒一跳（频率翻倍），单跳伤害 100 → 500（×5）。'
      ]},
      { name: '千涡穿阵　30000（卷涡弩炮）', desc: [
        '· 本体攻击间隔 -50%（3 秒 → 1.5 秒）。',
        '· 每次出手 50% 概率二连发（第二发同角度、同伤害）。',
        '· 子弹穿透上限 3 只 → 无限制。'
      ]},
      { name: '蒜毒骤发　I 30000 / II 100000（毒系）', desc: [
        '· 两级词条：一级蒜毒层数上限 30 → 60；二级改为无上限。',
        '· 只对毒机枪与蒜毒超级机枪生效。'
      ]},
      { name: '毒瘴缠身　30000（毒系）', desc: [
        '· 毒瘴结算频率 1.5 秒 → 0.5 秒，伤害 ×2。',
        '· 场上毒瘴上限 2 个 → 3 个。'
      ]},
      { name: '紫焰倾泻　30000（火焰机枪 / 火焰超级机枪）', desc: [
        '· 限买 4 次，每次紫火概率 +20%，买满 100% 后不再射黄火。',
        '· 火焰机枪：75% → 上限 100%；火焰超级机枪：25% → 上限 100%。'
      ]}
    ]
  },

  {
    cat: '七、僵尸图鉴',
    items: [
      { name: '高坚果僵尸', desc: ['· 10000 血 / 啃 200 / 移速 1 倍。'] },
      { name: '铁桶高坚果', desc: ['· 16000 血 / 铁桶壳 6000 / 啃 200。'] },
      { name: '黑橄榄僵尸', desc: ['· 15000 血 / 蓝壳 4000 / 啃 300 / 移速 1.5 倍。'] },
      { name: '黑橄榄高坚果 / 铁桶黑橄榄高坚果', desc: ['· 双层壳；铁桶黑橄榄 26000 血，是黑将军转化后的形态。'] },
      { name: '自爆小丑僵尸', desc: ['· 5000 血 / 啃 100 / 移速 2 倍；贴身 3 秒自爆，半径 150 秒杀植物。'] },
      { name: '各色巨人（白/蓝/黄/绿/红）', desc: ['· 白眼 30000、蓝眼 38000、黄眼 45000、绿眼 52000、红眼 60000，啃 1800。', '· 白眼半血投掷 1 只小鬼僵尸，黄眼半血投掷 5 只小鬼僵尸；红眼自带 10% 减伤，只作用于自身，不并入群体；半血觉醒各有召唤/加速/免红温等效果。'] },
      { name: '究极黑曜石巨人（领袖）', desc: [
        '· 48000 血 / 黑曜石护甲 32000 / 自带 90% 减伤 / 免疫击退 / 移速为普通僵尸一半。',
        '· 不免疫寒冷（冰冻）：冰系照常叠值、照常冻结；不免疫红温。',
        '· 只要在场，给全场普通僵尸提供 90% 减伤；领袖自身不吃群体护甲。',
        '· 出场规则：10 倍数波固定出领袖时从领袖池（黑曜石巨人 / 机枪黑橄榄将军）随机抽，本单位为池内之一；50 波后每波 2% 概率随机出 1~2 只；前 50 波常规波不出。'
      ]},
      { name: '黑机枪橄榄僵尸', desc: ['· 6000 血 / 啃 100 / 移速 1.5625；每 0.1 秒发射一发灰银色铁豌豆（80 伤害），敌方版本飞向最近植物。', '· 被超级魅惑菇招过来的魅惑版本，会反过来朝最近的敌方僵尸射同样的铁豆（80 伤害），加入我方火力。'] },
      { name: '黑机枪橄榄副将', desc: [
        '· 敌方单位，基础特性与黑机枪橄榄相同（6000 血 / 啃 100 / 移速 1.5625 / 铁豌豆 80）。',
        '· 每损失 1/10 血量，攻速与铁豆伤害升一档，最高为原来的 10 倍。',
        '· 免疫击退 / 寒冷（冰冻）。'
      ]},
      { name: '黑橄榄副将', desc: [
        '· 血 24000；一类壳层韧性 15000、二类桶层韧性 8000。',
        '· 防具还在时每 3 秒回复防具总韧性的 1/5（只回防具韧性、不回血量），防具掉光后停止回复也不回血。',
        '· 免疫击退 / 黄油 / 定身 / 寒冷（冰冻），不免疫红温；被它啃到的植物 3 秒内无法回血。'
      ]},
      { name: '机枪黑橄榄将军', desc: [
        '· 每 0.5 秒射一颗铁豆，铁豆基础伤害 80；每损失 1/10（10%）血，铁豆伤害 ×5、攻速 ×2（叠加乘算），单发伤害封顶为基础 80 的 50 倍（4000），攻速最高 ×20 封顶。',
        '· 移速比普通高坚果僵尸快 2.5 倍；啃食伤害 350/秒。',
        '· 免疫击退 / 黄油 / 定身 / 寒冷 / 魅惑 / 眩晕 / 吞噬；在场固定召唤 2 只机枪黑橄榄副将（自带增伤），召唤独立、不同生共死。'
      ]},
      { name: '小鬼僵尸', desc: [
        '· 240 血 / 啃 50 / 移速 1.5 倍 / 半径 10；由白眼、黄眼巨人半血时投掷出场。'
      ]},
      { name: '金鸡游艇国王（领袖）', desc: [
        '· 48000 血，外加一类游艇护甲 24000；冲撞伤害 2000，移速 5 倍，半径 35。',
        '· 每登场一次（含出逃重生归来）本场永久给全场僵尸 +20% 基础移速，加法叠加、无上限、不随国王死亡消失；撞到防碾压植物被击退 50px、顶回后继续撞，撞到不防碾压植物直接碾压。',
        '· 免疫击退，其余异常全免疫；被击败时原地生成究极小鬼国王。'
      ]},
      { name: '究极小鬼国王（领袖）', desc: [
        '· 32000 血 / 逃跑移速＝普通僵尸 2 倍 / 半径 25；只逃跑、不攻击不魅惑，向屏幕下方外逃。',
        '· 免疫击退，不会被击退；逃出场外后在僵尸生成点重新生成一只满血金鸡游艇国王；天生 10% 概率闪避本次攻击只受 1 血。'
      ]},
      { name: '舞王巡演车（领袖）', desc: [
        '· 64000 血，外加异类防具 32000；碾压伤害 2000，移速 60 像素/秒（吃速度倍率），半径 1.5 倍。',
        '· 在场光环：全屏所有僵尸免疫寒冷和冻结，并额外获得 20% 减伤；自身僵尸词条「合金舞台」：自带 60% 减伤。',
        '· 黑曜石巨人场地内：合金舞台 60%÷10=6%、光环 20%÷10=2%，与黑曜石巨人 90% 自然叠加；僵尸方所有减伤来源合计封顶 99%。',
        '· 免疫魅惑、吞噬、灰烬斩杀、击退、黄油定身、寒冷、红温、蒜毒；遇防碾压植物被顶回 50px，不硬碾。本版本暂不召唤伴舞。'
      ]},
      { name: '僵尸词条·闪避', desc: [
        '· 10% 概率闪避本次攻击只掉 1 血，闪避时回复 1000 血；选择该词条后闪避率升到 15%。'
      ]},
      { name: '僵尸词条·整装待发', desc: [
        '· 僵尸方铁豆基础伤害 ×5。',
        '· 机枪黑橄榄将军出场额外召 5 只机枪黑橄榄副将，不计入出怪上限。',
        '· 将军每次攻击 2% 概率放大招，向外散射 150 颗额外子弹，单次只触发一次、须释放完毕才能再触发，子弹数量与伤害只吃自身攻速倍率（封顶 10 倍）。'
      ]},
      { name: '黑将军（首领）', desc: [
        '· 96000 血 / 啃 200 / 移速 1.5 倍 / 体积 2 倍；与黑曜石领袖是两类不同首领。',
        '· 每 3 秒：移速 +0.5（封顶原速 4 倍 = 6.0），啃咬 ×2（封顶 100 万）。',
        '· 非防御植物一口秒杀并转化为铁桶黑橄榄高坚果；啃防御植物按当前啃咬伤害（封顶 100 万）结算，荆棘反伤同步。',
        '· 在场时其他僵尸各获得 400 护甲（亡魂将旗下翻倍为 800）；免疫击退、免疫死神之镰，冰冻叠值只吃 50%。'
      ]},
      { name: '魅惑僵尸', desc: [
        '· 我方单位，240 血 / 啃 50，由魅惑机枪基础 5% 概率召唤（可被「魅惑精通」提升，封顶 50%），会主动攻击敌方僵尸。',
        '· 体型缩小至半径 5，不显示血条；造成的伤害受我方魅惑机枪、超级魅惑机枪获得的力量影响。',
        '· 场上普通魅惑僵尸攒满 50 只时会自动融合为 1 只特种魅惑僵尸。'
      ]},
      { name: '特种魅惑僵尸', desc: [
        '· 由 50 只普通魅惑僵尸融合而成的特种单位，半径 20，打死即死、不会重生。',
        '· 血量 = 50 只普通魅惑总血量 ×100；攻击力 = 单只普通魅惑攻击力 ×100，再吃我方魅惑系力量加成。'
      ]},
      { name: '特种武装魅惑僵尸', desc: [
        '· 由 10 只特种魅惑僵尸进一步融合而成，半径 30，打死即死、不会重生。',
        '· 血量 = 10 只特种总血量 ×500；攻击力 = 单只特种攻击力 ×500，再吃我方魅惑系力量加成。'
      ]}
    ]
  },

  {
    cat: '八、状态与机制',
    items: [
      { name: '红温 / 燃烧 / 冰冻 / 火焰标记', desc: [
        '· 红温：赤焰系挂上，受伤 ×1.6（烈火燎原 ×6.6），死亡触发连环尸爆（2000，百步穿杨 ×20）；被冰弹清除。',
        '· 燃烧：紫火/黄火命中 +1 层，最多 10 层、永久持续；每层受伤 +2%，红温时每层 ×10（双赤焰词条 ×40）；被冰弹清空。',
        '· 冰冻：五档阈值，定身期间不移动不啃咬，冻结中冰伤 ×4（绝对零度 ×16）。',
        '· 火焰标记：火焰弹挂 1 秒，命中清冰冻。'
      ]},
      { name: '蒜毒与毒瘴', desc: [
        '· 毒系每次命中 +1 层蒜毒（基础上限 30，蒜毒骤发 I 60 / II 无上限）。',
        '· 满 5 层进中毒：每秒 20 × 当前层数，吃场上力量最高毒系植物的力量，走普通结算。',
        '· 满 30 层后每只僵尸单独计受击，每 20 次召一个毒瘴（召完清零）。',
        '· 毒瘴：初始 1 层 / 半径 50，每层 +5px（上限 400）；1.5 秒一跳，伤害 = 30 × 层数 + 0.8 × 最高毒系单发伤害，余烬 ×1.2；无僵尸立即消失；上限 2 个（毒瘴缠身 3 个）。'
      ]},
      { name: '蚀心瘴记 / 瘴印', desc: [
        '· 瘴记：每秒按层数流失最大生命，非真伤吃减伤；焚心蚀骨提到 3%/层并附加禁疗反噬。',
        '· 瘴印：满层清除爆发真伤；印落瘴爆下上限 2 层、20% 叠层、4000 + 10% 最大生命，并超限连续引爆。'
      ]},
      { name: '黑洞 / 护甲限伤', desc: [
        '· 黑洞吸怪吸弹（含僵尸方子弹），坍缩伤害 =（500 + 吸收弹伤 ×0.7）× 召唤植物力量加成；灰烬值斩杀对黑将军与黑曜石领袖无效。',
        '· 壳层是独立血层，先打壳再打本体；真伤直接打本体，无视壳和光环护甲。'
      ]},
      { name: '隐藏面板', desc: [
        '· 设置里「隐藏面板」开关：关掉后左右两侧游玩数值面板整体隐藏，再点恢复。'
      ]}
    ]
  }
];

function codexItemHtml(it){
  let h = '<div class="codex-item">';
  h += '<div class="codex-name">' + it.name + '</div>';
  (it.desc || []).forEach(function(line){
    h += '<div class="codex-line">' + line + '</div>';
  });
  h += '</div>';
  return h;
}

/* ==================== 图鉴（全屏独立页 + 顶部滑动分类） ==================== */
let codexTab = 0;

function openCodex(){
  if (!document.querySelector('#codexScreen')) return;
  const tabs = document.getElementById('codexTabs');
  const body = document.getElementById('codexBody');
  if (!tabs || !body){ notify('图鉴容器不存在，检查 index.html 是否加了 codexScreen'); return; }

  tabs.innerHTML = '';
  for (let i = 0; i < CODEX.length; i++){
    const b = document.createElement('button');
    b.className = 'codex-tab';
    b.textContent = CODEX[i].cat;
    b.setAttribute('data-i', i);
    b.onclick = function(){ codexTab = i; renderCodex(); };
    tabs.appendChild(b);
  }

  document.getElementById('codexScreen').classList.add('show');
  paused = true;              /* 打开图鉴 = 游戏暂停 */
  renderCodex();
}

function renderCodex(){
  const tabs = document.getElementById('codexTabs');
  const body = document.getElementById('codexBody');
  if (!tabs || !body) return;
  if (codexTab < 0 || codexTab >= CODEX.length) codexTab = 0;

  const btns = tabs.querySelectorAll('.codex-tab');
  for (let i = 0; i < btns.length; i++){
    if (i === codexTab) btns[i].classList.add('active');
    else btns[i].classList.remove('active');
  }

  /* 只显示当前分类，不做全部展开 */
  const sec = CODEX[codexTab];
  let html = '';
  for (let j = 0; j < sec.items.length; j++) html += codexItemHtml(sec.items[j]);
  body.innerHTML = html;
  body.scrollTop = 0;

  /* 让当前分类按钮滚到可见位置 */
  if (btns[codexTab] && btns[codexTab].scrollIntoView){
    try { btns[codexTab].scrollIntoView({ block:'nearest', inline:'center' }); } catch (e){}
  }
}

function closeCodex(){
  document.getElementById('codexScreen').classList.remove('show');
  /* 若从设置页打开图鉴，关闭后仍停在设置页、继续暂停；直接从游戏打开则恢复 */
  const st = document.getElementById('settingsScreen');
  paused = !!(st && st.classList.contains('show'));
  lastTime = performance.now();
}

/* ===== 更新公告：只保留当前版本，下次更新直接替换 CHANGELOG ===== */
const CHANGELOG = {
  version: '1.0',
  date: '2026-12-14',
  items: [
    ['A. 老植物单发伤害上调', '超级机枪射手单发 80→800、魅惑机枪单发 80→800、寒冰机枪单发 80→320、毒机枪单发 120→720；开火间隔与弹数一律不变。'],
    ['B. 机枪黑橄榄将军伤害封顶', '铁豆每 0.5 秒射 80 铁豆、每掉 10% 血伤害 ×5 攻速 ×2 乘算的机制保留；单发伤害封顶为基础 80 的 50 倍（4000），删除「伤害无上限」说法，攻速仍封顶 ×20；移速 ×2.5、啃食 350/秒、七项免疫、固定召 2 只独立副将均不变。'],
    ['C. 新增三只僵尸', '小鬼僵尸：240 血 / 啃 50 / 移速 1.5 倍 / 半径 10，由白眼、黄眼巨人半血投掷出场；金鸡游艇国王（领袖）：48000 血 + 游艇护甲 24000，冲撞 2000、移速 5 倍，每登场一次（含出逃重生归来）本场永久给全场僵尸基础移速 +20%（加法叠加、无上限、不随国王死亡消失），撞防碾压植物被击退 50px 顶回再撞、撞非防碾压直接碾压，免疫击退其余全免疫，被击败原地生成究极小鬼国王；究极小鬼国王（领袖）：32000 血 / 逃跑移速同普通僵尸 1 倍，只向屏幕下方外逃不攻击不魅惑，免疫击退，逃出场外在生成点重生满血金鸡游艇国王，天生 10% 闪避只受 1 血。'],
    ['D. 新增僵尸词条', '闪避：10% 闪避只掉 1 血、闪避回 1000 血，选中后闪避率升到 15%；整装待发：僵尸方铁豆基础伤害 ×5，机枪黑橄榄将军出场额外召 5 只机枪黑橄榄副将（不计出怪上限），将军每次攻击 2% 概率放大招向外散射 150 颗额外子弹，单次锁定放完才能再触发，子弹数量与伤害只吃自身攻速倍率（封顶 10 倍）。'],
    ['E. 出怪上限改为波次公式', '删除「同种僵尸最多 4 只」的重抽；50 波前最多 min(10, 3 + 回合数/2)，50 波后向 20 封顶 min(20, 回合数×0.4 + 10)，总数硬上限 20 只保留。'],
    ['F. 固定领袖与领袖池', '第 10 回合起逢 10 倍数回合固定出领袖：基础 1 只、每多 10 回合上限 +1、封顶 3 只，从领袖池（黑曜石领袖 / 机枪黑橄榄将军 / 金鸡游艇国王 / 舞王巡演车）随机；50 波后 2% 概率随机 1~2 只的逻辑原样保留。'],
    ['N. 新增领袖·舞王巡演车', '64000 血 + 异类防具 32000，碾压伤害 2000、移速 60 像素/秒（吃速度倍率），遇防碾压植物被顶回 50px 不硬碾。在场光环：全屏僵尸免疫寒冷冻结并额外 +20% 减伤；自身词条「合金舞台」自带 60% 减伤。黑曜石巨人场地内合金舞台 60%÷10=6%、光环 20%÷10=2%，与巨人 90% 叠加；僵尸方所有减伤来源合计封顶 99%。免疫魅惑/吞噬/灰烬斩杀/击退/黄油定身/寒冷/红温/蒜毒；本版本暂不召唤伴舞。'],
    ['G. 方向规则', '所有投掷单位一律朝植物方投出；曜辰坚果金蛋开洞把黑洞放在其正前方、朝僵尸一侧。'],
    ['H. 曜辰坚果金蛋修订', '旧濒死回溯（回半血 +1 倍盾）替换为护盾减少一半时触发：回滚到最近 4 秒前的血量 + 护盾快照，触发后进 10 秒冷却（持续记录 4 秒滚动历史）；护盾叠加显示在血条上；开洞瞬间获得 16000 护盾；黑洞可吸收僵尸方子弹；黑洞伤害/效果吃召唤植物力量加成 powerMult；明确不做黑洞爆炸回血与超额衰减。'],
    ['I. 玄钢地刺受击规则', '玄钢地刺只被砸击型（巨人这类）打到，普通啃咬与子弹打不到；限伤改为 50。'],
    ['J. 新增前排植物', '堡垒坚果：64000 血、无限伤、纯肉盾无机制；黑曜石堡垒坚果：96000 血、限伤 800，每 15 秒回最大血量 10% + 2500，受击记录敌方原始伤害（过限伤/减伤前），下次受击先反弹记录值再记新值，无词条时记录值÷场上僵尸总数平分全屏，吃红温全局加伤，非真实伤害、过敌方减伤。'],
    ['K. 新增植物词条', '冰萃火炼（25000）：黑曜石坚果、玄钢坚果、玄钢地刺、黑曜石堡垒坚果受到的伤害全部 ÷2；连锁玄营（25000）：黑曜石堡垒坚果反伤不再平均分摊，每个僵尸都吃完整记录值，先叠红温等全局加伤、最后 ×2，非真实伤害、过敌方减伤。'],
    ['L. 图鉴与公告补全', 'CODEX 图鉴补全新僵尸、两位新领袖、闪避/整装待发词条、两株前排植物、冰萃火炼/连锁玄营词条与全部规则说明；本公告即为本版 A–U 改动总览。'],
    ['M. 平衡与体验修订', '难度开局底子：普通/困难 移速×1.1、伤害×1.2、血量×1.2；炼狱/进化 ×1.3/×1.4/×1.6；诅咒 ×1.5/×1.8/×2.0（移速+50%、伤害+80%、血量+100%）。大哥荣耀改为大招概率 +23%、不再乘 3，伤害仍 ×3。铁豆击退距离 20px→10px。究极小鬼国王逃跑移速改为普通僵尸 2 倍，免疫击退，逃出场外在生成点重生满血金鸡游艇国王。超级魅惑菇召唤间隔改吃速度词条与基因攻速，最快 2 秒一波。魅惑僵尸不再享受敌方群体减伤与护甲加成。黑将军标为免疫击退。设置改为全屏独立页、打开即暂停。黑曜石堡垒坚果面板显示当前记录值。第 200 回合后回合积分不再增加。'],
    ['O. 新增融合究极植物·究极毁灭机枪射手', '300 血 / 2 秒一组 / 4 发 / 单发 800（毁灭机枪两倍）；每第 16 发换 5000 大毁灭菇子弹（毁灭机枪大弹两倍），溅射半径 100，打完休息 4 秒（战术充能 2 秒）。余烬弹：命中挂 3 秒余烬，寒冷目标本次 ×4/绝对零度 ×16 并追加冻结 1 秒，红温目标本次转等量红温爆炸（半径 100 不伤主目标），蒜毒目标追加 400×层数；对护甲伤害 ×1.5。词条枕戈待旦（10000）大弹后不休息、核能威慑（10000）每第 4 发即大弹。'],
    ['P. 新增普通植物·超级冷寂寒冰菇', '300 血 / 1 秒一发 / 单发 600；索敌 260，溅射 75（同伤害+寒冷）；直击冻结 2 秒，每次命中 +30 冻结值并挂 5 秒减速；吃绝对零度（冻结中 ×16、偶数次冰冻引爆 5000 真伤）。每 10 次攻击叠 1 层极寒之力（无上限）；每 50 次攻击触发寒冰毁灭菇爆发：全场 18000 灰烬 + 冻结 3 秒。极寒之力每层 +8% 伤害、前 200 层每层 +5% 攻速 +5% 溅射范围、每 10 层溅射冻结值 +5；死亡全场冻结 3 秒 + 36000 灰烬；层数与加成显示在左侧面板。词条悬冰百丈（20000）起手 +100 层、冰封千里（25000）索敌全屏。'],
    ['Q. 卷涡弩炮双专属词条', '狂澜万丈（30000）：命中螺旋 0.02→0.01 秒一跳、单跳 100→500；千涡穿阵（30000）：本体间隔 3→1.5 秒、每次出手 50% 二连发、穿透上限 3→无限。'],
    ['R. 僵尸数值修订', '舞王巡演车碾压伤害 5000→2000；究极小鬼国王逃跑移速 1→2 倍（图鉴与公告同步）。'],
    ['S. 新增冰系辅助植物·霜印冰蕊', '300 血 / 0.8 秒一发 / 单发 150，冰系子弹。命中主目标 +1 层霜印（12 秒），周围 80px 敌人各 +1 层；目标冻结时再 +2 层并刷新。霜印每层让目标受到的冰系伤害 +15%，基础上限 6 层，只放大冰系伤害（物理/火焰/毒/灰烬不吃）；死亡全场 +2 层。词条霜印无涯（20000）层数无上限、透骨霜寒（20000）每层 15%→50%。'],
    ['T. 新增冰系爆发植物·超级冷寂毁灭菇', '300 血 / 无普攻 / 不产阳光且种植不耗阳光。本局开局起记录全场冰系植物实际打出的伤害（未种下也记），记录跨回合全额继承、无折损无上限、死亡保留并由下一株继承。记录 ≥10 万且（僵尸进入约 60px 内 或 场上有任意领袖）时锁定，锁定后蓄力 5 秒再爆发（期间植株死亡也必定出手）：全屏灰烬 = 记录 ×3，附带该灰烬 ×20% 真伤；灰烬吃冰冻增伤；放完记录清零。冷寂「冰封千里」→灰烬 +200%，「悬冰百丈」→真伤 20%→50%。优先锁定（血量+防具）最高的僵尸并冰冻 1 秒。亡语：全屏灰烬 = 50 万 + 全场僵尸最大血量总和 ×50%。专属「燃尽此身」（25000，限 10 次）：每次冰系伤害计入记录值的效率 +10%，买满 100%→200%。'],
    ['U. 平衡调整', '铁豆不再击退训练假人。月亮神改为每秒回复：基础 4000，吃 50% 植物力量；金光 ×2、人造太阳 ×3、场上有太阳 ×2、半血 ×3 照旧；最后每株再加全场植物最大血量总和 ×1%。超级冷寂寒冰菇的寒冰毁灭菇爆发触发次数 60→50 次。'],
    ['V. 蒜毒与毒瘴重做', '毒系每次命中 +1 层蒜毒（基础上限 30）：满 5 层进中毒，每秒 20 × 层数，吃场上力量最高的毒系植物的力量；满 30 层后每只僵尸单独计受击，每 20 次召一个毒瘴、召完清零（余烬弹追加伤害不算受击）。毒瘴改为：初始 1 层 / 半径 50px，每层 +5px、上限 400px；每 1.5 秒结算 30 × 层数 + 0.8 × 场上毒系单发伤害最高者的伤害，余烬目标 ×1.2；满 2 个时新瘴并入最近一个（层数不变、半径 +50），120px 内并入（层数不变、半径 +20）；取消每秒 +30px 膨胀与旧的 (1+0.6×毒力量层)。'],
    ['W. 赤焰类新词条 + 火焰机枪改造', '新通用词条「百步穿杨」（25000）：赤焰弹无限穿透、死亡红温尸爆 ×20、火焰类子弹也附加红温；「烈火燎原」（30000）：任意攻击命中红温僵尸立刻触发同款红温爆炸，红温增伤 60%→660%。火焰机枪取消溅射 AOE、伤害改灰烬：75% 紫火 3200 / 25% 黄火 800；火焰超级机枪 25% 紫火 3600 / 75% 黄火 1200；专属「紫焰倾泻」（30000，限 4 次）每次紫火概率 +20%、买满 100%。新增燃烧：紫火/黄火命中 +1 层（上限 10、永久），每层受伤 +2%，红温时每层 ×10（双赤焰词条 ×40），被冰弹清空。'],
    ['X. 新毒系专属词条', '「蒜毒骤发」两级：I 30000（蒜毒上限 30→60）、II 100000（无上限）；「毒瘴缠身」30000：毒瘴结算 1.5 秒→0.5 秒、伤害 ×2、场上上限 2→3。']
  ]
};

function openChangelog(){
  const body = document.getElementById('changelogBody');
  const screen = document.getElementById('changelogScreen');
  if (!body || !screen) return;
  let html = '<div class="changelog-ver">版本 ' + CHANGELOG.version + '　' + CHANGELOG.date + '</div>';
  html += '<ul class="changelog-list">';
  for (let i = 0; i < CHANGELOG.items.length; i++){
    html += '<li><b>' + CHANGELOG.items[i][0] + '</b><span>' + CHANGELOG.items[i][1] + '</span></li>';
  }
  html += '</ul>';
  body.innerHTML = html;
  screen.classList.add('show');
  paused = true;
}
function closeChangelog(){
  document.getElementById('changelogScreen').classList.remove('show');
  const st = document.getElementById('settingsScreen');
  paused = !!(st && st.classList.contains('show'));
  lastTime = performance.now();
}
function fmt(n){
  /* 过万显万、过亿显亿、再往上兆/京/垓逐级 */
  const units = [['垓',1e20],['京',1e16],['兆',1e12],['亿',1e8],['万',1e4]];
  for (let i = 0; i < units.length; i++){
    if (n >= units[i][1]) return (n/units[i][1]).toFixed(2) + units[i][0];
  }
  return Math.floor(n).toString();
}

/* ==================== 植物模板 ==================== */
const PLANT_TEMPLATES = {
  destroyer:      { name:'毁灭机枪', color:'#5a2a8a', glow:'#c080ff', hp:300,  groupTime:2000, count:4, damage:400, hasBigShot:true, r:PLANT_R },
  cherry:         { name:'樱桃机枪', color:'#a02020', glow:'#ff6060', hp:300,  groupTime:2000, count:4, damage:600, aoe:true, r:PLANT_R },
  super:          { name:'超级机枪射手', color:'#2a6a2a', glow:'#80ff80', hp:300, groupTime:2000, count:6, damage:800, hasUlt:true, r:PLANT_R },
  obsidian:       { name:'黑曜石坚果', color:'#333333', glow:'#888888', hp:24000, groupTime:0, count:0, damage:0, isDefense:true, limitDmg:1000, regen:1500, r:DEF_R },
  charm:          { name:'魅惑机枪', color:'#d050a0', glow:'#ff90d0', hp:300, groupTime:1500, count:4, damage:800, hasCharm:true, r:PLANT_R },
  fire:           { name:'火焰机枪', color:'#d06020', glow:'#ffa060', hp:300, groupTime:1500, count:4, damage:120, hasFire:true, r:PLANT_R },
  ice:            { name:'寒冰机枪', color:'#2060d0', glow:'#60a0ff', hp:300, groupTime:1500, count:4, damage:320, hasIce:true, r:PLANT_R },
ice_super:      { name:'寒冰超级机枪射手', color:'#2060d0', glow:'#60a0ff', hp:300, groupTime:2000, count:6, damage:160, hasUlt:true, hasIce:true, r:PLANT_R },
  cherry_super:   { name:'樱桃超级机枪射手', color:'#a02020', glow:'#ff6060', hp:300, groupTime:2000, count:6, damage:600, aoe:true, hasUlt:true, r:PLANT_R },
  destroyer_super:{ name:'毁灭超级机枪射手', color:'#5a2a8a', glow:'#c080ff', hp:300, groupTime:2000, count:6, damage:400, hasUlt:true, hasBigShot:true, r:PLANT_R },
  blaze:          { name:'赤焰机枪', color:'#ff4500', glow:'#ffaa00', hp:300, groupTime:2000, count:4, damage:250, hasBlaze:true, r:PLANT_R },
  blaze_super:    { name:'赤焰超级机枪射手', color:'#ff4500', glow:'#ffaa00', hp:300, groupTime:2000, count:6, damage:400, hasUlt:true, hasBlaze:true, r:PLANT_R },
  sun_god:        { name:'太阳神', color:'#ffaa00', glow:'#ffdd44', hp:300, groupTime:2000, count:5, damage:300, sunGod:true, r:PLANT_R },
  moon_god:       { name:'月亮神', color:'#60a0ff', glow:'#a0c0ff', hp:300, groupTime:2000, count:5, damage:150, moonGod:true, r:PLANT_R },
  corn:           { name:'坍缩玉米投手', color:'#e0c020', glow:'#ffff60', hp:300, groupTime:2500, count:1, damage:200, corn:true, r:PLANT_R },
yaochen:        { name:'曜辰坚果', color:'#404060', glow:'#8080ff', hp:20000, groupTime:0, count:0, damage:0, isDefense:true, limitDmg:1000, noCrush:true, yaochen:true, r:DEF_R },
  spike:          { name:'玄钢地刺', color:'#606060', glow:'#a0a0a0', hp:8000, groupTime:500, count:2, damage:600, noBlock:true, noCrush:true, spike:true, limitDmg:50, r:PLANT_R },
  steel_nut:      { name:'玄钢坚果', color:'#505050', glow:'#a0a0a0', hp:16000, groupTime:0, count:0, damage:0, isDefense:true, limitDmg:1000, regen:1500, thorn:true, r:DEF_R },
  poison:         { name:'毒机枪', color:'#408040', glow:'#80ff80', hp:300, groupTime:1500, count:4, damage:720, poison:true, r:PLANT_R },
  poison_super:   { name:'蒜毒超级机枪', color:'#40a040', glow:'#a0ffa0', hp:300, groupTime:2000, count:6, damage:180, hasUlt:true, poison:true, r:PLANT_R },
  charm_super:    { name:'魅惑超级机枪', color:'#d050a0', glow:'#ff90d0', hp:300, groupTime:2000, count:6, damage:400, hasUlt:true, hasCharm:true, r:PLANT_R },
  fire_super:     { name:'火焰超级机枪', color:'#d06020', glow:'#ffa060', hp:300, groupTime:2000, count:6, damage:500, hasUlt:true, hasFire:true, r:PLANT_R },
  heartgrass:     { name:'蚀心瘴草', color:'#3a1a4a', glow:'#c060ff', hp:300, groupTime:2000, count:3, damage:300, heartgrass:true, r:PLANT_R },
  vortex:         { name:'卷涡弩炮', color:'#2a5a6a', glow:'#60d0ff', hp:300, groupTime:3000, count:1, damage:500, vortex:true, r:PLANT_R },
  iron_gunner:   { name:'铁豆机枪射手', color:'#8a909a', glow:'#d8dde4', hp:300, groupTime:2000, count:4, damage:800, hasIron:true, knockback:true, r:PLANT_R },
  iron_gunner_super: { name:'铁豆超级机枪射手', color:'#7a828c', glow:'#e8edf4', hp:300, groupTime:2000, count:6, damage:800, hasUlt:true, hasIron:true, knockback:true, r:PLANT_R },
  super_charm_shroom: { name:'超级魅惑菇', color:'#c04090', glow:'#ff90d0', hp:300, groupTime:0, count:0, damage:0, charmShroom:true, r:PLANT_R },
  fortress_nut:   { name:'堡垒坚果', color:'#7a6a4a', glow:'#c0a878', hp:64000, groupTime:0, count:0, damage:0, isDefense:true, noCrush:true, r:DEF_R },
  obsidian_fortress: { name:'黑曜石堡垒坚果', color:'#2a2a2e', glow:'#9a9aa2', hp:96000, groupTime:0, count:0, damage:0, isDefense:true, noCrush:true, limitDmg:800, regen:2500, obsidianFort:true, r:DEF_R },
  /* ===== 融合版本土化新植物 ===== */
  doom_gatling:   { name:'究极毁灭机枪射手', color:'#3a1a5a', glow:'#d090ff', hp:300, groupTime:2000, count:4, damage:800, hasBigShot:true, emberShot:true, r:PLANT_R },
  avalanche:      { name:'超级冷寂寒冰菇', short:'超寒', color:'#1e5a9a', glow:'#a0e0ff', hp:300, groupTime:1000, count:0, damage:600, avalanche:true, r:PLANT_R },
  frostmark:      { name:'霜印冰蕊', color:'#3a6a9a', glow:'#90d0ff', hp:300, groupTime:800, count:1, damage:150, hasIce:true, frostMark:true, r:PLANT_R },
  cold_doom:      { name:'超级冷寂毁灭菇', short:'冷毁', color:'#123a5a', glow:'#b0e8ff', hp:300, groupTime:0, count:0, damage:0, superDoom:true, r:PLANT_R }
};

/* ==================== 僵尸模板 ==================== */
const ZOMBIE_TEMPLATES = {
  wallnut:        { name:'高坚果僵尸', color:'#8b5a2b', glow:'#b090c0', hp:10000, biteDmg:200, layers:[] },
  iron_nut:       { name:'铁桶高坚果', color:'#8b5a2b', glow:'#a0a0a0', hp:16000, biteDmg:200, layers:[['铁桶','#c8c8c8',6000]] },
black_olive:    { name:'黑橄榄僵尸', color:'#2a2a2a', glow:'#555', hp:15000, biteDmg:300, speedMult:1.5, layers:[['黑橄榄壳','#3a5cff',4000]] },
  black_iron_nut: { name:'黑橄榄高坚果', color:'#2a2a2a', glow:'#555', hp:20000, biteDmg:300, speedMult:1.5, layers:[['黑橄榄壳','#3a5cff',4000],['铁桶','#c8c8c8',6000]] },
  iron_black_nut: { name:'铁桶黑橄榄高坚果', color:'#2a2a2a', glow:'#a0a0a0', hp:26000, biteDmg:300, speedMult:1.5, layers:[['黑橄榄壳','#3a5cff',6000],['铁桶','#c8c8c8',8000]] },
  clown:          { name:'自爆小丑僵尸', color:'#d02020', glow:'#ff6060', hp:5000, biteDmg:100, speedMult:2.0, layers:[] },
  giant_white:    { name:'白眼巨人', color:'#808080', glow:'#ffffff', hp:30000, biteDmg:1800, r:ZOMBIE_R*1.5, giant:'white', layers:[] },
  giant_blue:     { name:'蓝眼巨人', color:'#4060a0', glow:'#60a0ff', hp:38000, biteDmg:1800, r:ZOMBIE_R*1.5, giant:'blue', layers:[] },
  giant_yellow:   { name:'黄眼巨人', color:'#c0a020', glow:'#ffff60', hp:45000, biteDmg:1800, r:ZOMBIE_R*1.5, giant:'yellow', layers:[] },
  giant_green:    { name:'绿眼巨人', color:'#208040', glow:'#60ff60', hp:52000, biteDmg:1800, r:ZOMBIE_R*1.5, giant:'green', layers:[] },
giant_red:      { name:'红眼巨人', color:'#a02020', glow:'#ff6060', hp:60000, biteDmg:1800, r:ZOMBIE_R*1.5, giant:'red', layers:[] },
  black_general:  { name:'黑将军', color:'#111111', glow:'#f00', hp:96000, biteDmg:200, speedMult:1.5, r:ZOMBIE_R*2, leader:true, immuneKnockback:true, layers:[] },
  obsidian_leader:{ name:'究极黑曜石巨人', color:'#1a1a22', glow:'#6060ff', hp:48000, biteDmg:1800, speedMult:0.5, r:ZOMBIE_R*1.5, giant:'obsidian', obsidianLeader:true, immuneKnockback:true, dmgReduction:0.9, layers:[['黑曜石护甲','#3a3a5c',32000]] },
  olive_gunner:   { name:'黑机枪橄榄僵尸', color:'#2a2a2a', glow:'#777', hp:6000, biteDmg:100, speedMult:1.5625, gunner:true, layers:[] },
  olive_gunner_lt:{ name:'黑机枪橄榄副将', color:'#3a2a1a', glow:'#ffb060', hp:6000, biteDmg:100, speedMult:1.5625, gunner:true, lieutenant:true, immuneKnockback:true, immuneCold:true, layers:[] },
  olive_elite:   { name:'黑橄榄副将', color:'#1a2a4a', glow:'#6a9aff', hp:24000, biteDmg:300, speedMult:1.5, oliveElite:true, immuneKnockback:true, immuneButter:true, immuneStun:true, immuneCold:true, layers:[['黑橄榄壳','#3a5cff',15000],['黑橄榄桶','#c8c8c8',8000]] },
  iron_leader:   { name:'机枪黑橄榄将军', color:'#3a3f4a', glow:'#b8bcc4', hp:48000, biteDmg:350, speedMult:2.5, r:ZOMBIE_R*1.5, leader:true, ironLeader:true, immuneKnockback:true, immuneButter:true, immuneStun:true, immuneCold:true, immuneCharm:true, immuneDevour:true, layers:[] },
  charmed:        { name:'魅惑僵尸', color:'#d050a0', glow:'#ff90d0', hp:240, biteDmg:50, isCharmed:true, r:5, layers:[] },
  imp:            { name:'小鬼僵尸', color:'#c88a5a', glow:'#ffb080', hp:240, biteDmg:50, speedMult:1.5, r:10, layers:[] },
  imp_king:       { name:'金鸡游艇国王', color:'#e8b400', glow:'#fff060', hp:48000, biteDmg:2000, speedMult:5, r:35, leader:true, impKing:true, chargeDmg:2000, immuneKnockback:true, immuneButter:true, immuneStun:true, immuneCold:true, immuneCharm:true, immuneDevour:true, layers:[['游艇护甲','#ffd040',24000]] },
  imp_king_escape:{ name:'究极小鬼国王', color:'#b06020', glow:'#ff9040', hp:32000, biteDmg:0, speedMult:2, r:25, leader:true, impKingEscape:true, immuneKnockback:true, immuneButter:true, immuneStun:true, immuneCold:true, immuneCharm:true, immuneDevour:true, layers:[] },
  stage_car:      { name:'舞王巡演车', color:'#eef2f5', glow:'#ffd76a', hp:64000, biteDmg:0, crushDmg:2000, speedMult:1.2, r:ZOMBIE_R*1.5, leader:true, stageCar:true, immuneKnockback:true, immuneButter:true, immuneStun:true, immuneCold:true, immuneCharm:true, immuneDevour:true, immuneBlaze:true, immunePoison:true, layers:[['异类防具','#d8dee6',32000]] }
};

/* ==================== 全局状态 ==================== */
let plants = [], zombies = [], bullets = [], enemyBullets = [], effects = [], blackholes = [], poisons = [], spirals = [];
let floatTextCount = 0;   /* 伤害飘字在屏数量计数，封顶 40，防刷屏掉帧（不改数值） */
let gameOver = false, lastTime = 0, round = 1;
/* 暂停（图鉴打开时） / 训练模式 / 是否有一局正在进行（决定退出时要不要问存档） */
let paused = false;
let trainingMode = false;
let runActive = false;
let rafId = null;   /* 唯一的 rAF 循环句柄：重开/读档前先取消旧循环，防止多个循环叠加导致越玩越卡 */
/* 训练模式统计：只算原始 DPS，不吃任何词条 */
let trainStats = { elapsed: 0, last: 0 };
let selectedRoles = [];
let buffs = {};
let pendingBuffs = [];
let damageStats = {}, totalDamage = 0;
let statsDirty = true;   /* 伤害统计面板脏标记：仅数值变化时才重绘 DOM，避免每帧 innerHTML 重排卡顿 */
let score = 2000, sun = 2000;

/* ===== 五档难度：0 普通 / 1 困难 / 2 炼狱 / 3 进化 / 4 诅咒 =====
   hpGrow：血量线性成长系数（总血 = 基础 ×(1+hpGrow×(回合-1))）
   armor：每回合叠加的群体护甲（护甲 = armor×回合）
   biteGrow：啃咬线性成长系数（啃咬 = 基础 ×(1+biteGrow×(回合-1))）
   reward：回合基础积分（进化 ×1.5、诅咒 ×2 在结算处再乘）
   maxPlants：可选植物数
   baseSpd/baseDmg/baseHp：方案A 开局一次性底子倍率（spawn 时乘一次，不复利）
   ashPierce：灰烬（坍缩黑洞）是否无视护甲；进化/诅咒先扣防具 */
const DIFFICULTIES = [
  { name:'普通', hpGrow:0.2, armor:5,   biteGrow:0.1, reward:1000, maxPlants:3, baseSpd:1.1, baseDmg:1.2, baseHp:1.2, ashPierce:true  },
  { name:'困难', hpGrow:0.5, armor:10,  biteGrow:0.2, reward:2000, maxPlants:3, baseSpd:1.1, baseDmg:1.2, baseHp:1.2, ashPierce:true  },
  { name:'炼狱', hpGrow:1.0, armor:20,  biteGrow:0.5, reward:3000, maxPlants:3, baseSpd:1.3, baseDmg:1.4, baseHp:1.6, ashPierce:true  },
  { name:'进化', hpGrow:2.0, armor:50,  biteGrow:1.0, reward:4000, maxPlants:4, baseSpd:1.3, baseDmg:1.4, baseHp:1.6, ashPierce:false },
  { name:'诅咒', hpGrow:3.0, armor:100, biteGrow:2.0, reward:6000, maxPlants:5, baseSpd:1.5, baseDmg:1.8, baseHp:2.0, ashPierce:false }
];
let difficulty = 0;
function diffCfg(){ return DIFFICULTIES[Math.max(0, Math.min(DIFFICULTIES.length - 1, difficulty))]; }
/* 主界面五档选择：点按钮切难度；syncDifficultyUI 同步高亮（读档回填用） */
function selectDifficulty(i){
  difficulty = Math.max(0, Math.min(DIFFICULTIES.length - 1, Math.floor(i || 0)));
  syncDifficultyUI();
}
function syncDifficultyUI(){
  const btns = document.querySelectorAll('#difficultyRow .diff-btn');
  btns.forEach(function(b){
    b.classList.toggle('active', parseInt(b.getAttribute('data-d'), 10) === difficulty);
  });
}
let godAvailable = false, hasGod = false, hasForce = false, hasZero = false;
let hasSunCreate = false, hasGold = false;
let shopBuffs = { pierce:0, crit:0, thorn:0, charge:0, hpUp:0, economy:0, iceBreak:0, explosive:0, gene:0, scythe:0, charmMastery:0, heavyHit:0 };
let boughtOnce = { crit:false, thorn:false, charge:false, economy:false, explosive:false, scythe:false, precision:false };

/* 积分暴涨（前 5 轮随机出现，2000 积分购买）：0 = 没买；5 = 每轮多得 500% */
let scoreBoost = 0;

/* 商店专属词条（全部限买一次，全局共享） */
let spBuffs = {
  gunEssence: 0, coldSnap: 0, boomRoar: 0,
  humanSun: false, goldShine: false, absoluteZero: false,
  bruteForce: false, brotherGlory: false,
  cornGreed: false, cornRuin: false,
  yaoGreed: false, yaoRuin: false,
  heartFenyin: false, heartYinluo: false,
  iceQuench: false, obsidianLink: false,
  doomRest: false, doomNuke: false,
  avalancheFull: false, avalancheHundred: false,
  vortexFury: false, vortexChain: false,
  frostNoCap: false, frostPen50: false,
  garlicBurst: 0, poisonCloudBind: false,
  blazePierce: false, blazeRampage: false,
  firePurple: 0,
  doomRecord: 0
};

/* 超级冷寂寒冰菇：极寒之力层数（全场共享、无上限） */
let avalancheStacks = 0;

/* 超级冷寂毁灭菇：冰系伤害记录值（本局共享，跨回合继承，死亡保留） */
let doomRecord = 0;
const DOOM_MIN_RECORD = 100000;
const DOOM_WINDUP = 5000;   /* 锁定后蓄力 5 秒，期间即使植株死亡也必定出手 */
let doomPending = null;
function doomRecordRate(){ return 1 + 0.1 * (spBuffs.doomRecord || 0); }

/* 僵尸词条（9 的倍数回合选择，整局有效） */
let zombieBuffs = { ghostBanner:false, obsidianArmor:false, dodge:false, rally:false };
let zombieBuffPickedThisRound = false;
/* 金鸡游艇国王永久加速层数：每登场一次（含出逃重生归来）本场 +20% 基础移速，加法叠加、无上限、不随国王死亡消失 */
let impKingBoostStacks = 0;

/* 太阳 / 月亮：全场共享，各最多 1 个 */
let sunOrbLife = 0;
let moonOrbLife = 0;

function hasRole(k){ return selectedRoles.indexOf(k) >= 0; }
function hasAnySuper(){
  return ['super','ice_super','cherry_super','destroyer_super','poison_super','blaze_super','charm_super','fire_super']
    .some(function(k){ return hasRole(k); });
}

function arena(){ return { x:PAD, y:PAD, w:W - PAD*2, h:H - PAD*2 }; }
function getBuff(k, t){ return buffs[k] ? buffs[k][t] : 0; }
function speedMult(k){ return 1 + 0.3 * getBuff(k, 'speed'); }
function powerMult(k){ return 1 + (k === 'cherry_super' ? 0.8 : 0.6) * getBuff(k, 'power'); }
function hpMult(k){ return 1 + 0.4 * getBuff(k, 'hp'); }
function sameGrid(a, b){ return Math.abs(a.x - b.x) < 62 && Math.abs(a.y - b.y) < 62; }

/* ==================== 选人流程 ==================== */
function showRoleSelect(isTraining){
  trainingMode = !!isTraining;
  document.getElementById('sideSelect').style.display = 'none';
  document.getElementById('roleSelect').style.display = 'flex';
  document.getElementById('roleTitle').textContent = trainingMode ? '训练模式' : '植物方';
  const dc = diffCfg();
  document.getElementById('roleDesc').textContent = trainingMode
    ? '打木桩测原始 DPS：不选词条、不存档，最多 3 个植物'
    : ('难度【' + dc.name + '】最多选择 ' + dc.maxPlants + ' 个植物');
  document.getElementById('startBtn').style.display = 'none';
  selectedRoles = [];
  const search = document.getElementById('roleSearch');
  if (search){ search.value = ''; search.oninput = function(){ renderRoleChoices(search.value.trim()); }; }
  renderRoleChoices('');
}

function renderRoleChoices(keyword){
  const box = document.getElementById('roleChoices');
  box.innerHTML = '';
  const kw = (keyword || '').toLowerCase();
  for (const k in PLANT_TEMPLATES){
    const t = PLANT_TEMPLATES[k];
    if (kw && t.name.toLowerCase().indexOf(kw) < 0) continue;
    const d = document.createElement('div');
    d.className = 'choice' + (selectedRoles.indexOf(k) >= 0 ? ' selected' : '');
    d.id = 'role_' + k;
    d.innerHTML = '<h3>' + t.name + '</h3><span>' + t.hp + '血</span>';
    d.onclick = function(){ toggleRole(k, d); };
    box.appendChild(d);
  }
}
/* ==================== 选人流程（续） ==================== */
function toggleRole(k, d){
  const max = trainingMode ? 3 : diffCfg().maxPlants;
  const t = PLANT_TEMPLATES[k];
  if (selectedRoles.indexOf(k) >= 0){
    openConfirm('确定移除【' + t.name + '】？', function(){
      selectedRoles = selectedRoles.filter(function(x){ return x !== k; });
      const el = document.getElementById('role_' + k);
      if (el) el.classList.remove('selected');
      document.getElementById('startBtn').style.display = selectedRoles.length ? 'inline-block' : 'none';
    });
  } else {
    if (selectedRoles.length >= max){ notify('最多只能选 ' + max + ' 个植物！'); return; }
    openConfirm('确定加入【' + t.name + '】？', function(){
      selectedRoles.push(k);
      const el = document.getElementById('role_' + k);
      if (el) el.classList.add('selected');
      document.getElementById('startBtn').style.display = selectedRoles.length ? 'inline-block' : 'none';
    });
  }
}
function confirmRoleSelect(){
  if (selectedRoles.length === 0) return;
  if (trainingMode) startTraining(selectedRoles.slice());
  else startGame(selectedRoles.slice());
}
function backToSide(){
  trainingMode = false;
  document.getElementById('sideSelect').style.display = 'block';
  document.getElementById('roleSelect').style.display = 'none';
}

/* 退出游戏：先问要不要存档（训练模式不问） */
function askExit(){
  if (runActive && !trainingMode){ openSaveModal(); return; }
  forceExitToMenu();
}
function forceExitToMenu(){
  cancelAnimationFrame(rafId);
  rafId = null;
  runActive = false;
  trainingMode = false;
  paused = false;
  gameOver = true;
  const _setScr = document.getElementById('settingsScreen');
  if (_setScr) _setScr.classList.remove('show');
  document.getElementById('result').style.display = 'none';
  document.getElementById('statsPopup').style.display = 'none';
  document.getElementById('trainHud').style.display = 'none';
  document.getElementById('saveModal').style.display = 'none';
  document.getElementById('importModal').style.display = 'none';
  document.getElementById('startScreen').style.display = 'flex';
  backToSide();
}
/* 兼容旧引用 */
function restartToMenu(){ askExit(); }

/* 重置一局的全部状态（开局 / 导入存档 / 训练模式共用） */
function resetRunState(roles, diff){
  difficulty = Math.max(0, Math.min(DIFFICULTIES.length - 1, Math.floor(diff || 0)));
  selectedRoles = roles.slice();
  round = 1;
  score = 2000;
  sun = 2000;
  scoreBoost = 0;
  godAvailable = roles.includes('super') && Math.random() < 0.02;
  hasGod = false;
  hasForce = false;
  hasZero = false;
  hasSunCreate = false;
  hasGold = false;
  shopBuffs = { pierce:0, crit:0, thorn:0, charge:0, hpUp:0, economy:0, iceBreak:0, explosive:0, gene:0, scythe:0, charmMastery:0, heavyHit:0 };
  boughtOnce = { crit:false, thorn:false, charge:false, economy:false, explosive:false, scythe:false, precision:false };
  shopRoll = null;
  spBuffs = {
    gunEssence: 0, coldSnap: 0, boomRoar: 0,
    humanSun: false, goldShine: false, absoluteZero: false,
    bruteForce: false, brotherGlory: false,
    cornGreed: false, cornRuin: false,
    yaoGreed: false, yaoRuin: false,
    heartFenyin: false, heartYinluo: false,
    iceQuench: false, obsidianLink: false,
    doomRest: false, doomNuke: false,
    avalancheFull: false, avalancheHundred: false,
    vortexFury: false, vortexChain: false,
    frostNoCap: false, frostPen50: false,
    garlicBurst: 0, poisonCloudBind: false,
    blazePierce: false, blazeRampage: false,
    firePurple: 0,
    doomRecord: 0
  };
  avalancheStacks = 0;
  doomRecord = 0;
  doomPending = null;
  zombieBuffs = { ghostBanner:false, obsidianArmor:false, dodge:false, rally:false };
  zombieBuffPickedThisRound = false;
  impKingBoostStacks = 0;
  spirals = [];
  sunOrbLife = 0;
  moonOrbLife = 0;
  buffs = {};
  roles.forEach(function(r){ buffs[r] = { speed:0, power:0, hp:0, ult:0, boom:0, freezeLv:0 }; });
  pendingBuffs = [];
  damageStats = {};
  totalDamage = 0;
  statsDirty = true;
  trainStats = { elapsed:0, last:0 };
}

function startGame(roles){
  resetRunState(roles, difficulty);
  trainingMode = false;
  document.getElementById('trainHud').style.display = 'none';
document.getElementById('startScreen').style.display = 'none';
  initRound();
  runActive = true;
  paused = false;
  lastTime = performance.now();
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(loop);
}
/* ==================== 训练模式（木桩测原始 DPS） ==================== */
const TRAIN_HP = 1e9;        /* 木桩 10 亿血 */
const TRAIN_REGEN = 1e8;     /* 每秒回 1 亿 */

function startTraining(roles){
  resetRunState(roles, 0);   /* 训练模式不吃任何词条，强化全 0，按普通难度 */
  trainingMode = true;
  document.getElementById('startScreen').style.display = 'none';
  initTraining();
  runActive = true;
  paused = false;
  lastTime = performance.now();
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(loop);
}

function initTraining(){
  const a = arena();
  bullets = []; enemyBullets = []; effects = []; blackholes = []; poisons = [];
  plants = []; zombies = [];
  damageStats = {}; totalDamage = 0;
  statsDirty = true;
  trainStats = { elapsed:0, last:0 };
  gameOver = false;
  document.getElementById('result').style.display = 'none';
  document.getElementById('statsPopup').style.display = 'none';

  const cx = a.x + a.w * 0.62, cy = a.y + a.h / 2;

  /* 木桩僵尸：10 亿血、每秒回 1 亿，站场地正中 */
  const dummy = makeZombieObj('wallnut', cx, cy);
  dummy.key = 'dummy';
  dummy.name = '木桩僵尸';
  dummy.color = '#7a5230';
  dummy.glow = '#ffdd88';
  dummy.r = Math.max(34, Math.min(50, a.w * 0.07));
  dummy.hp = TRAIN_HP;
  dummy.maxHp = TRAIN_HP;
  dummy.layers = [];
  dummy.isDummy = true;
  dummy.regenPerSec = TRAIN_REGEN;
  dummy.vx = 0;
  zombies.push(dummy);

  /* 植物贴桩站位：紧贴木桩左侧，纵向排开 */
  const n = selectedRoles.length;
  const gap = 68;
  selectedRoles.forEach(function(k, i){
    /* 站木桩左下，避开左上角数值面板，看得见自己打的输出 */
    const p = makePlantObj(k, cx - 150 + (i % 2) * 34, cy + 100 + (i - (n - 1) / 2) * gap);
    p.baseY = p.y;
    plants.push(p);
    damageStats[p.name] = 0;
    if (p.isSunGod)  sunOrbLife  = 15000;
    if (p.isMoonGod) moonOrbLife = 15000;
  });

  document.getElementById('trainHud').style.display = 'block';
  updateTrainHud();
}

function quitTraining(){
  forceExitToMenu();
}

function updateTrainHud(){
  const secs = Math.max(0.1, trainStats.elapsed / 1000);
  const dps = totalDamage / secs;
  document.getElementById('trainDps').textContent = fmt(dps);
  document.getElementById('trainLast').textContent = fmt(trainStats.last);
  document.getElementById('trainTotal').textContent = fmt(totalDamage);
}

/* ==================== 存档码（手动导出 / 导入） ==================== */
const SAVE_VER = 1;

function buildSaveState(){
  return {
    v: SAVE_VER,
    r: round,
    sc: score,
    su: Math.floor(sun),
    hd: difficulty,
    ro: selectedRoles.slice(),
    bf: buffs,
    sb: shopBuffs,
    bo: boughtOnce,
    zb: zombieBuffs,
    sp: spBuffs,
    bt: scoreBoost,
    ga: godAvailable ? 1 : 0,
    fl: [hasGod ? 1 : 0, hasForce ? 1 : 0, hasZero ? 1 : 0, hasSunCreate ? 1 : 0, hasGold ? 1 : 0],
    ob: [Math.round(sunOrbLife), Math.round(moonOrbLife)],
    av: avalancheStacks,
    dr: doomRecord
  };
}

function encodeSave(st){
  const json = JSON.stringify(st);
  return 'PZ' + SAVE_VER + '-' + btoa(unescape(encodeURIComponent(json)));
}

function decodeSave(code){
  code = String(code || '').replace(/\s+/g, '');
  if (!code) return null;
  let ver = SAVE_VER, body = code;
  const m = code.match(/^PZ(\d+)-/i);
  if (m){ ver = parseInt(m[1], 10); body = code.slice(m[0].length); }
  let st = null;
  try { st = JSON.parse(decodeURIComponent(escape(atob(body)))); } catch (e){ return null; }
  if (!st || typeof st !== 'object') return null;
  return migrateSave(st, ver);
}

/* 旧版本码逐级补齐：缺的字段用默认值，不让整档作废 */
function migrateSave(st, ver){
  function num(v, d){ return (typeof v === 'number' && isFinite(v)) ? v : d; }
  const out = {
    v: SAVE_VER,
    r: Math.max(1, Math.floor(num(st.r, 1))),
    sc: Math.max(0, Math.floor(num(st.sc, 2000))),
    su: Math.max(0, Math.floor(num(st.su, 2000))),
    hd: Math.max(0, Math.min(DIFFICULTIES.length - 1, Math.floor(num(st.hd, 0)))),
    ro: Array.isArray(st.ro) ? st.ro.filter(function(k){ return !!PLANT_TEMPLATES[k]; }) : [],
    bf: (st.bf && typeof st.bf === 'object') ? st.bf : {},
    sb: (st.sb && typeof st.sb === 'object') ? st.sb : {},
    bo: (st.bo && typeof st.bo === 'object') ? st.bo : {},
    zb: (st.zb && typeof st.zb === 'object') ? st.zb : {},
    sp: (st.sp && typeof st.sp === 'object') ? st.sp : {},
    bt: num(st.bt, 0),
    ga: st.ga ? 1 : 0,
    fl: Array.isArray(st.fl) ? st.fl : [0, 0, 0, 0, 0],
    ob: Array.isArray(st.ob) ? st.ob : [0, 0],
    av: Math.max(0, Math.floor(num(st.av, 0))),
    dr: Math.max(0, num(st.dr, 0))
  };
  return out;
}

function applySaveState(st){
  if (!st || !Array.isArray(st.ro) || st.ro.length === 0){
    notify('存档码里没有可用的植物数据（可能不是本游戏的存档），已退回开始界面。');
    forceExitToMenu();
    return;
  }
  resetRunState(st.ro, st.hd);
  round = Math.max(1, st.r);
  score = st.sc;
  sun = st.su;
  scoreBoost = st.bt;
  /* 极寒之力层数随存档恢复（旧存档没有 av 字段时按 0 处理） */
  avalancheStacks = Math.max(0, Math.floor(st.av || 0));
  /* 超级冷寂毁灭菇记录值随存档恢复 */
  doomRecord = Math.max(0, st.dr || 0);

  /* 强化等级 */
  Object.keys(buffs).forEach(function(r){
    const b = st.bf[r] || {};
    buffs[r] = {
      speed: Math.max(0, Math.floor(b.speed || 0)),
      power: Math.max(0, Math.floor(b.power || 0)),
      hp: Math.max(0, Math.floor(b.hp || 0)),
      ult: Math.max(0, Math.floor(b.ult || 0)),
      boom: Math.max(0, Math.floor(b.boom || 0)),
      freezeLv: Math.max(0, Math.floor(b.freezeLv || 0))
    };
  });

  /* 商店词条 */
  Object.keys(shopBuffs).forEach(function(k){
    shopBuffs[k] = Math.max(0, Math.floor(st.sb[k] || 0));
  });
  Object.keys(boughtOnce).forEach(function(k){
    boughtOnce[k] = !!st.bo[k];
  });
  Object.keys(spBuffs).forEach(function(k){
    if (typeof spBuffs[k] === 'boolean') spBuffs[k] = !!st.sp[k];
    else spBuffs[k] = Math.max(0, Math.floor(st.sp[k] || 0));
  });

  /* 僵尸词条选择随存档保留：读档后已选的不再重选 */
  ZOMBIE_BUFF_DEFS.forEach(function(o){ zombieBuffs[o.id] = !!(st.zb && st.zb[o.id]); });

  /* 一次性机制标记 */
  godAvailable = !!st.ga;
  hasGod = !!st.fl[0];
  hasForce = !!st.fl[1];
  hasZero = !!st.fl[2];
  hasSunCreate = !!st.fl[3];
  hasGold = !!st.fl[4];
  sunOrbLife = Math.max(0, st.ob[0] || 0);
  moonOrbLife = Math.max(0, st.ob[1] || 0);

  syncDifficultyUI();
  document.getElementById('startScreen').style.display = 'none';
  document.getElementById('trainHud').style.display = 'none';
  trainingMode = false;

  /* 存档记录的是「阵容 + 强化 + 积分 + 阳光 + 回合」，导入后从该回合重新开打 */
  initRound();
  runActive = true;
  paused = false;
  lastTime = performance.now();
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(loop);
}

/* ---- 存档弹窗 ---- */
function openSaveModal(){
  /* 旧版 html 没有存档弹窗：直接回菜单，不卡住 */
  if (!document.querySelector('#saveModal')){ forceExitToMenu(); return; }
  document.getElementById('saveTitle').textContent = '是否保存本局存档？';
  document.getElementById('saveAsk').style.display = 'block';
  document.getElementById('saveResult').style.display = 'none';
  document.getElementById('saveModal').style.display = 'flex';
}
function doSaveCode(){
  const code = encodeSave(buildSaveState());
  document.getElementById('saveCode').value = code;
  document.getElementById('saveTitle').textContent = '存档码已生成';
  document.getElementById('saveAsk').style.display = 'none';
  document.getElementById('saveResult').style.display = 'block';
}
function copySaveCode(){
  const ta = document.getElementById('saveCode');
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, ta.value.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e){ ok = false; }
  if (ok){ notify('已复制到剪贴板。'); return; }
  if (navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(ta.value).then(function(){
      notify('已复制到剪贴板。');
    }, function(){
      notify('手机不允许自动复制，请长按文本框全选后手动复制。');
    });
    return;
  }
  notify('手机不允许自动复制，请长按文本框全选后手动复制。');
}
function exitAfterSave(){ forceExitToMenu(); }
function exitWithoutSave(){ forceExitToMenu(); }
function closeSaveModal(){ document.getElementById('saveModal').style.display = 'none'; }

/* ---- 导入弹窗 ---- */
function openImport(){
  if (!document.querySelector('#importModal')) return;
  document.getElementById('importCode').value = '';
  document.getElementById('importModal').style.display = 'flex';
}
function closeImport(){ document.getElementById('importModal').style.display = 'none'; }
function doImportCode(){
  const raw = document.getElementById('importCode').value;
  if (!raw || !raw.trim()){ notify('请先粘贴存档码。'); return; }
  const st = decodeSave(raw);
  if (!st){
    notify('存档码无效或复制不完整，请重新复制整串再试。');
    return;
  }
  closeImport();
  applySaveState(st);
}

function tryNextRound(){
  /* 敌方强化词条：第 9 回合起在 9 的倍数回合弹出，只列还没选过的；全选完不再弹 */
  if (round % 9 === 0 && ZOMBIE_BUFF_DEFS.some(function(o){ return !zombieBuffs[o.id]; })){
    openZombieBuffModal();
    return;
  }
  advanceRound();
}

/* 应用植物强化、回合结算并进入下一回合；pendingBuffs 为空就跳过应用，不再拦截 */
function advanceRound(){
  pendingBuffs.forEach(function(b){
    const t = buffs[b.target];
    if (b.type === 'speed') t.speed++;
    if (b.type === 'power') t.power++;
    if (b.type === 'hp') t.hp++;
    if (b.type === 'ult') t.ult++;
    if (b.type === 'boom') t.boom++;
    if (b.type === 'freezeLv') t.freezeLv++;
    if (b.type === 'god') hasGod = true;
    if (b.type === 'force') hasForce = true;
    if (b.type === 'zero') hasZero = true;
    if (b.type === 'sun_creation') hasSunCreate = true;
    if (b.type === 'gold_shine') hasGold = true;
  });
  pendingBuffs = [];

  /* 回合结算：经济核心翻倍 + 积分暴涨加成；进化 ×1.5、诅咒 ×2 */
  const dc = diffCfg();
  let baseReward = dc.reward;
  if (difficulty === 3) baseReward = Math.round(baseReward * 1.5);
  else if (difficulty === 4) baseReward = baseReward * 2;
  let reward = baseReward;
  if (boughtOnce.economy) reward *= 2;
  if (scoreBoost > 0) reward += Math.max(100, Math.round(baseReward * scoreBoost));
  /* 200 回合后积分封顶：不再增加积分（阳光奖励不受影响） */
  if (round < 200) score += reward;
  if (boughtOnce.economy) sun += reward;
  /* 积分暴涨：第 10 轮后每轮 -10%，最低降到每轮 100（倍率 0.2） */
  if (round > 10 && scoreBoost > 0) scoreBoost = Math.max(0.2, scoreBoost * 0.9);

  round++;
  initRound();
  lastTime = performance.now();
}

/* ==================== 植物对象 ==================== */
function makePlantObj(key, x, y){
const t = PLANT_TEMPLATES[key];
  const sM = speedMult(key);
  const pM = powerMult(key);
  const hM = hpMult(key) + shopBuffs.hpUp * 1.0;
  const hpMax = t.hp * hM;
  let dmg = t.damage * pM;
  if (key.indexOf('super') >= 0 && hasGod) dmg *= 3;

  /* 基因重组：每层攻速 +15%（间隔缩短）、伤害 +20% */
  const gLv = shopBuffs.gene;
  let atkGap = t.groupTime / sM / Math.pow(1.15, gLv);
  /* 印落瘴爆：攻速 +100%（2 秒一组 → 1 秒一组） */
  if (t.heartgrass && spBuffs.heartYinluo) atkGap = atkGap / 2;
  dmg = dmg * Math.pow(1.2, gLv);

  const obj = {
    key: key,
    name: t.name,
    color: t.color,
    glow: t.glow,
    r: t.r,
    x: x,
    y: y,
    baseY: y,
    hp: hpMax,
    maxHp: hpMax,
    groupTime: atkGap,
    count: t.count,
    damage: dmg,
    aoe: !!t.aoe,
    hasUlt: !!t.hasUlt,
    hasBigShot: !!t.hasBigShot,
    hasCharm: !!t.hasCharm,
    hasFire: !!t.hasFire,
    hasIce: !!t.hasIce,
    hasBlaze: !!t.hasBlaze,
    hasIron: !!t.hasIron,
    knockback: !!t.knockback,
    charmShroom: !!t.charmShroom,
    summonTimer: 8000,
    healBlockTimer: 0,
    isDefense: !!t.isDefense,
    noBlock: !!t.noBlock,
    noCrush: !!t.noCrush,
    limitDmg: t.limitDmg || 0,
    isYaochen: !!t.yaochen,
    isSpike: !!t.spike,
    isThorn: !!t.thorn,
    isPoison: !!t.poison,
    isSunGod: !!t.sunGod,
    isMoonGod: !!t.moonGod,
    isCorn: !!t.corn,
    isPoisonSuper: key === 'poison_super',
    isHeartgrass: !!t.heartgrass,
    isVortex: !!t.vortex,
    isAvalanche: !!t.avalanche,
    isFrostMark: !!t.frostMark,
    isSuperDoom: !!t.superDoom,
    shortName: t.short || t.name.slice(0, 2),
    emberShot: !!t.emberShot,
    baseAtk: t.damage || 0,
    dmgRatio: dmg / ((t.damage || 1) || 1),
    regenBase: t.regen || 0,
speedMult: sM,
    powerMult: pM,
    hpMult: hM,
    state: 'idle',
    stateTimer: 600,
    queue: [],
    ult: false,
    ultRemaining: 0,
    ultFireTimer: 0,
    shotCount: 0,
    regenTimer: 15000,
    ultBonus: getBuff(key, 'ult'),
    boomBonus: getBuff(key, 'boom'),
    critChance: boughtOnce.crit ? 0.2 : 0,
    pierceAmt: shopBuffs.pierce * 0.1,

    /* 太阳神 / 月亮神 */
    sunCount: 0,
    shotsForSun: 0,

    /* 曜辰坚果：开洞状态机 */
    holeState: 'cooling',
    holeTimer: 5000,
    holeRef: null,

    /* 曜辰坚果：回溯 + 护盾 */
    reviveCd: 0,
    shield: 0,
    shieldCap: 0,
    brimMax: 0,

    /* 玄钢坚果 */
    thornTick: 0,

    /* 黑曜石堡垒坚果：记录敌方打出的原始伤害（过限伤/减伤之前），下次先反弹再记新值 */
    obsidianFort: !!t.obsidianFort,
    recorded: 0,

    /* 战术充能：开局 1.5 秒金身 */
    godShield: boughtOnce.charge ? 1500 : 0
  };
  if (obj.isYaochen) obj.brimMax = hpMax;

  /* 卷涡弩炮专属词条：千涡穿阵（本体间隔 -50%、50% 二连发、穿透无限）；狂澜万丈在螺旋生成时生效 */
  if (obj.isVortex && spBuffs.vortexChain){
    obj.groupTime = obj.groupTime / 2;
    obj.vortexDouble = true;
    obj.pierceUnlimited = true;
  }

  return obj;
}
/* ==================== 僵尸对象 ==================== */
function makeZombieObj(key, x, y){
  const t = ZOMBIE_TEMPLATES[key];
  const dc = diffCfg();
  /* 血量线性成长：总血 = 基础 ×(1+hpGrow×(回合-1)) */
  const grow = 1 + dc.hpGrow * (round - 1);
  /* 方案A 开局一次性底子加成：spawn 时乘一次，不复利 */
  const baseHp = dc.baseHp;
  const totalHp = Math.round(t.hp * grow * baseHp);
  const layers = [];
  if (t.layers){
    t.layers.forEach(function(l){
layers.push({ name: l[0], color: l[1], hp: Math.round(l[2] * grow * baseHp), max: Math.round(l[2] * grow * baseHp) });
    });
  }
  /* 啃咬线性成长：啃咬 = 基础 ×(1+biteGrow×(回合-1))，再吃底子伤害倍率 */
  const biteDmg = Math.round((t.biteDmg || 0) * (1 + dc.biteGrow * (round - 1)) * dc.baseDmg);

  const z = {
    key: key,
    name: t.name,
    color: t.color,
    glow: t.glow,
    r: t.r || ZOMBIE_R,
    x: x,
    y: y,
    hp: totalHp,
    maxHp: totalHp,
    layers: layers,
    dead: false,
    biting: false,
    biteDmg: biteDmg,
    isCharmed: !!t.isCharmed,
    speedMult: t.speedMult || 1,
    vx: -(ZOMBIE_SPEED * (t.speedMult || 1) * dc.baseSpd),
    vy: 0,
    slowMult: 1,

    /* 状态 */
    dmgReduction: t.dmgReduction || 0,
    leaderArmor: 0,
    freezeVal: 0,
    freezeTimer: 0,
    freezeCount: 0,
    slowTimer: 0,
    frostMark: 0,
    frostTimer: 0,
    frostNotified: false,
    emberTimer: 0,
    slowNotified: false,
    fireTimer: 0,
    blazeTimer: 0,
    blazeNotified: false,
    chained: false,
    bleeding: 0,
    bleedTick: 0,
    poisonStack: 0,
    poisonTick: 0,
    poisonHit: 0,
    burnStack: 0,
    ashFreeze: 0,
    ashGrey: false,

    /* 蚀心瘴草：瘴 / 蚀心瘴记 / 瘴印 */
    heartDu: 0,
    heartMark: 0,
    heartSeal: 0,
    heartMarkTick: 0,
    heartOwnerName: '',

    /* 特殊 */
    clownTimer: 0,
    giant: t.giant || null,
    giantDone: false,
    leader: !!t.leader,
    obsidianLeader: !!t.obsidianLeader,
    gunner: !!t.gunner,
    lieutenant: !!t.lieutenant,
    oliveElite: !!t.oliveElite,
    ironLeader: !!t.ironLeader,
    impKing: !!t.impKing,
    impKingEscape: !!t.impKingEscape,
    stageCar: !!t.stageCar,
    chargeDmg: t.chargeDmg || 0,
    crushDmg: t.crushDmg || 0,
    scatterLeft: 0,
    scatterTimer: 0,
    immuneKnockback: !!t.immuneKnockback,
    immuneButter: !!t.immuneButter,
    immuneStun: !!t.immuneStun,
    immuneCold: !!t.immuneCold,
    immuneCharm: !!t.immuneCharm,
    immuneDevour: !!t.immuneDevour,
    immuneBlaze: !!t.immuneBlaze,
    immunePoison: !!t.immunePoison,
    noMerge: !!t.noMerge,
    eliteRegenTimer: 3000,
    gunTimer: t.ironLeader ? 500 : 100,
    leaderTimer: 3000,
    spawnX: x
  };
return z;
}

/* ==================== 回合初始化 ==================== */
function initRound(){
  const a = arena();
  bullets = [];
  enemyBullets = [];
  effects = [];
  blackholes = [];
  poisons = [];
  spirals = [];
  damageStats = {};
  totalDamage = 0;
  statsDirty = true;
  plants = [];
  zombies = [];
  gameOver = false;
  doomPending = null;

  document.getElementById('result').style.display = 'none';
  document.getElementById('statsPopup').style.display = 'none';

  /* 纵向分层：攻击植物在上方（后排），防御/地刺在中间偏下（前排，靠近僵尸）；
     每层内纵向铺开，互不重叠，前后两排拉开距离 */
  const defs = [], atks = [];
  selectedRoles.forEach(function(k){
    const t = PLANT_TEMPLATES[k];
    const p = makePlantObj(k, 0, a.y + a.h / 2);
    if (t.spike || t.isDefense) defs.push(p); else atks.push(p);
    plants.push(p);
    damageStats[p.name] = 0;

    /* 魅惑僵尸（普通/特种/武装）造成的总伤害单开一个统计条目 */
    damageStats['魅惑僵尸'] = 0;

    /* 太阳神 / 月亮神：开局即有一个召唤物（全场共享） */
    if (p.isSunGod)  sunOrbLife  = 15000;
    if (p.isMoonGod) moonOrbLife = 15000;
  });

  function layerSlot(list, xCol, yTop, yBot, yOff){
    const n = list.length;
    yOff = yOff || 0;
    /* 彼此收窄聚拢，但贴图不得重合：纵向间距至少 2*r+8；超出区间则整体居中外扩 */
    const minGap = 2 * PLANT_R + 8;
    const band = yBot - yTop;
    const gap = n <= 1 ? 0 : Math.max(band / (n - 1), minGap);
    const totalH = gap * (n - 1);
    const startY = (yTop + yBot) / 2 - totalH / 2;
    list.forEach(function(p, i){
      p.x = xCol;
      p.y = startY + gap * i + yOff;
      p.baseY = p.y;
    });
  }
  /* 攻击植物：上方后排（18%~30% 屏高），彼此收窄聚拢、贴图不重合，水平居中 */
  layerSlot(atks, a.x + a.w * 0.5, a.y + a.h * 0.18, a.y + a.h * 0.30);
  /* 防御植物：整体上挪 25 像素（中间偏上），水平居中与后排对齐 */
  layerSlot(defs, a.x + a.w * 0.5, a.y + a.h * 0.48, a.y + a.h * 0.62, -25);

  /* 刷怪：删掉「同种僵尸最多 4 只」的重抽限制；数量随波次增长：
     round ≤ 50：min(10, 随回合)，即 min(10, max(3, 3+floor(round/2)))；
     round > 50：向 20 封顶，即 min(20, floor(round*0.4)+10)；场上总数硬上限 20。 */
  const zCount = round <= 50
    ? Math.min(10, Math.max(3, 3 + Math.floor(round / 2)))
    : Math.min(20, Math.floor(round * 0.4) + 10);
  let pool = Object.keys(ZOMBIE_TEMPLATES).filter(function(k){
    return k !== 'charmed' && k !== 'black_general' && k !== 'obsidian_leader' && k !== 'olive_gunner_lt' && k !== 'olive_elite' && k !== 'iron_leader' && k !== 'imp_king' && k !== 'imp_king_escape' && k !== 'stage_car';
  });
  if (round < 3){
    pool = pool.filter(function(k){ return k.indexOf('giant') !== 0; });
  }

  const chosen = [];
  for (let i = 0; i < zCount; i++){
    chosen.push(pool[Math.floor(Math.random() * pool.length)]);
  }

  /* 僵尸排在屏幕最下方，横向铺开，尽量不重叠；数量过多时槽位压紧才会重叠 */
  chosen.forEach(function(k, i){
    if (zombies.length >= 20) return;   /* 场上僵尸总数硬上限 20，达到则不再补普通怪 */
    const slot = Math.min(72, (a.w - 120) / Math.max(1, chosen.length));
    const zx = a.x + a.w - 50 - i * slot;
    const zy = a.y + a.h - 40 - ZOMBIE_R;
    zombies.push(makeZombieObj(k, zx, zy));
    /* 黑机枪橄榄出场时，身旁附带一只副将（不另占名额，仍受总数 20 上限约束） */
    if (k === 'olive_gunner' && zombies.length < 20){
      zombies.push(makeZombieObj('olive_gunner_lt', zx - slot, zy));
    }
  });

  /* 黑将军：10 的倍数回合额外登场，不占名额；整装待发（rally）词条下额外召 5 只机枪黑橄榄副将，不计出怪上限 */
  if (round % 10 === 0){
    const gen = makeZombieObj('black_general', a.x + a.w - 85, a.y + a.h - 40 - ZOMBIE_R * 2);
    zombies.push(gen);
    if (zombieBuffs.rally){
      for (let k = 0; k < 5; k++){
        const lt = makeZombieObj('olive_gunner_lt', gen.x - 70 - k * 60, gen.y + (Math.random()-0.5)*40);
        zombies.push(lt);
      }
    }
  }

  /* 领袖固定出场：第 10 回合起逢 10 倍数回合固定出，基础 1 只，每多 10 回合上限 +1，封顶 3 只，
     从领袖池（黑曜石巨人 / 机枪黑橄榄将军 / 金鸡游艇国王）随机抽；50 回合后概率随机那套原样保留、与固定套并行。
     黑将军照旧只在 10 倍数回合额外出场、不占名额。 */
  const LEADER_POOL = ['obsidian_leader', 'iron_leader', 'imp_king', 'stage_car'];
  const spawnLeader = function(lk, idx){
    const slot = Math.min(72, (a.w - 120) / Math.max(1, 3));
    const py = a.y + a.h - 40 - ZOMBIE_R * 1.5;
    /* 领袖固定从右侧生成带入场：用本波序号错开，不再按全场僵尸总数线性左移，
       避免场上堆积后被推到左屏外/左侧出现；并钳制在场地内 */
    const zr = ZOMBIE_R * 1.5;
    let sx = a.x + a.w - 110 - (idx || 0) * slot;
    sx = Math.max(a.x + zr, Math.min(a.x + a.w - zr, sx));
    const nz = makeZombieObj(lk, sx, py);
    /* 金鸡游艇国王：每次登场本场永久 +20% 基础移速（加法叠加） */
    if (lk === 'imp_king') impKingBoostStacks++;
    /* 机枪黑橄榄将军被动：在场固定召唤 2 只机枪黑橄榄副将（独立、不同生共死） */
    if (lk === 'iron_leader'){
      for (let k = 0; k < 2; k++){
        const lt = makeZombieObj('olive_gunner_lt', nz.x - slot * (k + 1), nz.y);
        lt.name = '机枪黑橄榄副将';
        zombies.push(lt);
      }
    }
    zombies.push(nz);
  };
  if (round % 10 === 0){
    const leaderN = Math.min(3, Math.floor(round / 10));
    for (let i = 0; i < leaderN; i++){
      spawnLeader(LEADER_POOL[Math.floor(Math.random() * LEADER_POOL.length)], i);
    }
  }
  /* 50 回合后：每波 2% 概率随机出 1~2 只领袖（原样保留，与固定套并行） */
  if (round > 50 && Math.random() < 0.02){
    const extra = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < extra; i++){
      spawnLeader(LEADER_POOL[Math.floor(Math.random() * LEADER_POOL.length)], i);
    }
  }

  zombieBuffPickedThisRound = false;
  /* 新回合：护甲重新补满（复位初始化标记，由 applyAuras 补满到本回合上限） */
  for (let i = 0; i < zombies.length; i++) zombies[i].armorInitialized = false;
  applyAuras();
}

function applyAuras(){
  const generalAlive = zombies.some(function(z){ return z.key === 'black_general' && !z.dead; });
  const obsAlive = zombies.some(function(z){ return z.obsidianLeader && !z.dead; });
  const stageCarAlive = zombies.some(function(z){ return z.stageCar && !z.dead; });
  const generalArmor = 400 * (zombieBuffs.ghostBanner ? 2 : 1);
  /* 难度护甲：五档每回合 5/10/20/50/100，随回合数实时叠加 */
  const diffArmor = diffCfg().armor * round;
  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    /* 魅惑僵尸（isCharmed）已转为我方战力，不享受敌方群体减伤与护甲加成，
       清零其减伤/护甲后跳过后续敌方光环结算 */
    if (z.isCharmed){
      z.dmgReduction = 0;
      z.maxArmor = 0;
      z.leaderArmor = 0;
      continue;
    }
    /* 注意：此处不再无条件 z.leaderArmor=0，否则受击扣甲每帧被刷回、血条永远满值。
       剩余护甲只在下方按 armorInitialized 补满或收敛。 */
    /* 减伤改为累加模型，所有来源合计后封顶 99%：
       红眼巨人自身 10%；黑曜石巨人自身 90%、其在场给全场普通僵尸 90%；
       舞王巡演车合金舞台自身 60%（黑曜石场地内 ÷10=6%）、其在场光环给全场普通僵尸 20%（黑曜石场地内 ÷10=2%）。 */
    let dr = 0;
    if (z.giant === 'red') dr += 0.10;
    if (z.obsidianLeader) dr += 0.90;
    if (!z.leader && obsAlive) dr += 0.90;
    if (z.stageCar) dr += obsAlive ? 0.06 : 0.60;
    if (!z.leader && stageCarAlive) dr += obsAlive ? 0.02 : 0.20;
    z.dmgReduction = Math.min(0.99, dr);
    /* 群体护甲只加给普通僵尸，领袖（黑将军/黑曜石巨人）自身不吃 */
    let aura = 0;
    if (!z.leader && !z.obsidianLeader){
      aura += diffArmor;
      if (generalAlive) aura += generalArmor;
      if (zombieBuffs.obsidianArmor && obsAlive) aura += 1000;
    }
    /* maxArmor 为当前回合护甲上限；leaderArmor 为剩余护甲，受击扣减后保留，
       不再每帧重置（否则扣甲无效、血条显示异常）。新僵尸首次补满，
       回合开始时由刷怪函数把 armorInitialized 复位重新补满。 */
    z.maxArmor = aura;
    if (z.armorInitialized){
      if (z.leaderArmor > aura) z.leaderArmor = aura;
    } else {
      z.leaderArmor = aura;
      z.armorInitialized = true;
    }
  }
}

function bounce(o, r){
  const a = arena();
  if (o.x - r < a.x){ o.x = a.x + r; o.vx = Math.abs(o.vx); }
  if (o.x + r > a.x + a.w){ o.x = a.x + a.w - r; o.vx = -Math.abs(o.vx); }
  if (o.y - r < a.y){ o.y = a.y + r; o.vy = Math.abs(o.vy); }
  if (o.y + r > a.y + a.h){ o.y = a.y + a.h - r; o.vy = -Math.abs(o.vy); }
}

/* ==================== 伤害入口 ==================== */
function zombieHasArmor(z){
  if (z.leaderArmor > 0) return true;
  for (let i = 0; i < z.layers.length; i++){
    if (z.layers[i].hp > 0) return true;
  }
  return false;
}

function damageZombie(z, rawDmg, x, y, src, opt){
  opt = opt || {};
  if (!z || z.dead || z.isCharmed) return 0;

  /* 闪避：词条 dodge 基础 10%、选中后 15%；究极小鬼国王天生 10% 闪避只受 1 血 */
  const dodgeRate = z.impKingEscape ? 0.1 : (zombieBuffs.dodge ? 0.15 : 0);
  if (dodgeRate > 0 && Math.random() < dodgeRate){
    z.hp = Math.max(1, z.hp);
    if (zombieBuffs.dodge && !z.impKingEscape){
      z.hp = Math.min(z.maxHp, z.hp + 1000);
      effects.push({ type:'text', x:z.x, y:z.y-40, text:'闪避！回 1000', life:900, maxLife:900, color:'#80d0ff' });
    } else {
      effects.push({ type:'text', x:z.x, y:z.y-40, text:'闪避！', life:900, maxLife:900, color:'#80d0ff' });
    }
    return 1;
  }

  let dmg = rawDmg;
  if (opt.crit) dmg *= 2;
  /* 红温：受伤 ×1.6（烈火燎原 → ×6.6）；带余烬标记（究极毁灭机枪射手）时再 +0.1 */
  if (z.blazeTimer > 0) dmg *= (spBuffs.blazeRampage ? (z.emberTimer > 0 ? 6.7 : 6.6) : (z.emberTimer > 0 ? 1.7 : 1.6));
  /* 燃烧：每层受伤 +2%（封顶 10 层）；目标红温时每层 ×10，同时持「百步穿杨 + 烈火燎原」两条赤焰词条时 ×40 */
  if (z.burnStack > 0){
    let per = 0.02 * z.burnStack;
    if (z.blazeTimer > 0) per *= (spBuffs.blazePierce && spBuffs.blazeRampage) ? 40 : 10;
    dmg *= (1 + per);
  }
  /* 霜印：只放大冰系伤害（物理/火焰/毒/灰烬不吃） */
  if (opt.ice && z.frostMark > 0) dmg *= (1 + z.frostMark * frostPerLayer());
  if (z.dmgReduction > 0) dmg *= (1 - z.dmgReduction);

  const isTrue = !!opt.trueDmg;
const isAsh = !!opt.ash;

  if (!isTrue){
    /* 破甲穿击：按比例无视部分护甲 */
    if (opt.pierceArmor && opt.pierceArmor > 0){
      dmg = dmg * (1 + opt.pierceArmor);
    }
  }

  dmg = Math.max(1, Math.floor(dmg));

  /* 超级冷寂毁灭菇：记录全场冰系植物实际打出的伤害（自己打出的灰烬/真伤不带 ice，不计入） */
  if (opt.ice && hasRole('cold_doom')) doomRecord += dmg * doomRecordRate();

  if (!isTrue){
    let left = dmg;
    if (isAsh && diffCfg().ashPierce){
      /* 普通/困难/炼狱：灰烬无视护甲，直击本体；进化/诅咒先扣防具 */
      left = 0;
    } else {
      /* 先扣壳层：蓝壳 → 铁桶；armorMul（究极毁灭机枪射手命中对护甲 ×1.5）只放大扣甲量，不额外消耗子弹伤害 */
      const aMul = opt.armorMul || 1;
      for (let i = 0; i < z.layers.length && left > 0; i++){
        const L = z.layers[i];
        if (L.hp <= 0) continue;
        const use = Math.min(L.hp / aMul, left);
        L.hp -= use * aMul;
        left -= use;
      }
      /* 再扣将军光环护甲 */
      if (left > 0 && z.leaderArmor > 0){
        const use = Math.min(z.leaderArmor / aMul, left);
        z.leaderArmor -= use * aMul;
        left -= use;
      }
    }
    if (left > 0) z.hp -= Math.min(left, z.hp);
    if (isAsh && diffCfg().ashPierce) z.hp -= Math.min(dmg, z.hp);
  } else {
    z.hp -= Math.min(dmg, z.hp);
  }

  /* 死神之镰：本体血量低于 10% 直接斩杀（所有领袖免疫，含舞王巡演车） */
  if (boughtOnce.scythe && !z.leader && z.hp > 0 && z.hp <= z.maxHp * 0.1){
    z.hp = 0;
    effects.push({ type:'text', x:z.x, y:z.y-40, text:'斩杀！', life:1000, maxLife:1000, color:'#ff00ff' });
  }

  if (damageStats[src] !== undefined){
    damageStats[src] += dmg;
    totalDamage += dmg;
    statsDirty = true;
}
  if (settings.showDmgText && floatTextCount < 40){
    floatTextCount++;
    effects.push({
      type: 'floatText',
      x: x + (Math.random() - 0.5) * 20,
      y: y,
      vy: -0.1,
      text: '-' + dmg + (opt.crit ? '!' : ''),
      life: 800,
      maxLife: 800,
      color: opt.crit ? '#ff0' : '#ff4d4d'
    });
  }

  if (z.hp <= 0 && !z.dead){
    if (z.isDummy){
      /* 木桩被打空血：立刻重置满血，继续测 */
      z.hp = z.maxHp;
      z.barHp = z.maxHp;
      effects.push({ type:'text', x:z.x, y:z.y-z.r-16, text:'木桩重置', life:1200, maxLife:1200, color:'#ffdd44' });
    } else {
      killZombie(z);
    }
  }

  if (z.isDummy){
    trainStats.last = dmg;
    if (damageStats[src] === undefined){ totalDamage += dmg; statsDirty = true; }
  }
  return dmg;
}

function killZombie(z){
  if (z.dead) return;
  z.dead = true;

  /* 金鸡游艇国王被击败：原地生成一只究极小鬼国王（逃跑） */
  if (z.impKing){
    const esc = makeZombieObj('imp_king_escape', z.x, z.y);
    zombies.push(esc);
    effects.push({ type:'text', x:z.x, y:z.y-50, text:'究极小鬼国王出逃！', life:1500, maxLife:1500, color:'#ff9040' });
  }

  /* 红温连环尸爆：先挂红温，再结算（百步穿杨 → ×20） */
  if (z.blazeTimer > 0) blazeBurst(z, '红温连环尸爆');
}
/* ==================== 子弹 ==================== */
function fireBullet(p, angle, dmg, aoe, big, type){
  bullets.push({
    x: p.x,
    y: p.y,
    vx: Math.cos(angle) * BULLET_SPEED,
    vy: Math.sin(angle) * BULLET_SPEED,
    damage: dmg,
    aoe: !!aoe,
    big: !!big,
    type: type || 'normal',
    color: p.color,
    dead: false,
    sourceName: p.name,
    pm: p.powerMult || 1,
    baseAtk: p.baseAtk || 0,
    knockback: !!p.knockback,
    isHeartgrass: !!p.isHeartgrass,
    crit: Math.random() < (p.critChance || 0),
    pierce: p.pierceAmt || 0,
    pierceLeft: (type === 'blaze') ? (spBuffs.blazePierce ? 999999 : 2) : ((type === 'vortex') ? (p.pierceUnlimited ? 999999 : 3) : 0),
    pierceDone: false,
    pierced: [],
    /* 究极毁灭机枪射手：余烬弹标记 */
    ember: !!p.emberShot,
    /* 霜印冰蕊：命中挂霜印 */
    frostMark: !!p.isFrostMark,
    /* 卷涡弩炮：命中生成的螺旋参数（狂澜万丈：0.01 秒一跳、单跳 500） */
    spiralFast: !!(p.isVortex && spBuffs.vortexFury),
    spiralDmg: (p.isVortex && spBuffs.vortexFury) ? 500 : 100
  });
}

function startGroup(p){
  if (zombies.every(function(z){ return z.dead; })) return;
  let nearest = null;
  let nd = Infinity;
  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    if (z.dead || z.isCharmed) continue;
    const d = Math.hypot(z.x - p.x, z.y - p.y);
    if (d < nd){ nd = d; nearest = z; }
  }
  if (!nearest) return;
  const baseAngle = Math.atan2(nearest.y - p.y, nearest.x - p.x);
let gap = p.groupTime / Math.max(1, p.count);
  if (gap < MIN_ATTACK_GAP) gap = MIN_ATTACK_GAP;
  for (let i = 0; i < p.count; i++){
    p.queue.push({ time: gap * (i + 1), angle: baseAngle, damage: p.damage, aoe: p.aoe });
  }
  p.state = 'firing';
  p.stateTimer = p.groupTime;
}

function startUlt(p){
  if (p.ult) return;
  p.ult = true;
  p.ultRemaining = 6000;
  p.ultFireTimer = 0;
  p.hp = Math.min(p.maxHp, p.hp + p.maxHp);
  p.queue = [];
  p.state = 'idle';
  effects.push({ type:'text', x:p.x, y:p.y-40, text:'大招！', life:1200, maxLife:1200, color:'#ffdd44' });
}

/* ==================== 植物更新 ==================== */
function updatePlants(dt){
  for (let pi = 0; pi < plants.length; pi++){
    const p = plants[pi];
    if (p.hp <= 0) continue;

    /* 战术充能：开局金身倒计时 */
    if (p.godShield > 0) p.godShield -= dt;
    /* 黑橄榄副将啃咬挂的 3 秒禁疗倒计时 */
    if (p.healBlockTimer > 0) p.healBlockTimer -= dt;

    /* ---------- 超级魅惑菇：每 8 秒召唤一波（随机 3~9 只，加权池，无上限） ---------- */
    if (p.charmShroom){
      p.summonTimer -= dt;
      if (p.summonTimer <= 0){
        /* 召唤间隔同开火间隔：吃植物速度词条 speedMult 与基因攻速 1.15^gLv，
           与开火间隔同一套倍率；最快封顶 2000ms，不会越点越快 */
        const gLv = shopBuffs.gene;
        p.summonTimer = Math.max(2000, 8000 / (p.speedMult || 1) / Math.pow(1.15, gLv));
        const count = 3 + Math.floor(Math.random() * 7);
        const pool = [['black_olive', 0.25], ['black_iron_nut', 0.20], ['clown', 0.20], ['olive_gunner', 0.20], ['giant_red', 0.15]];
        for (let s = 0; s < count; s++){
          let r = Math.random(), acc = 0, pick = 'black_olive';
          for (let q = 0; q < pool.length; q++){ acc += pool[q][1]; if (r < acc){ pick = pool[q][0]; break; } }
          const m = makeZombieObj(pick, p.x + (Math.random() - 0.5) * 40, p.y + (Math.random() - 0.5) * 40);
          m.isCharmed = true;
          m.noMerge = true;
          m.r = 10;
          /* 血量 = 同模型敌方僵尸 1/10（makeZombieObj 已按回合成长），无层壳 */
          const total = m.hp + m.layers.reduce(function(sum, L){ return sum + L.hp; }, 0);
          m.layers = [];
          m.maxHp = Math.max(1, Math.round(total / 10));
          m.hp = m.maxHp;
          /* 吃超级魅惑菇的力量加成 */
          m.biteDmg = Math.round(m.biteDmg * (p.powerMult || 1));
          /* 朝僵尸方（右）移动作战 */
          m.vx = Math.abs(ZOMBIE_SPEED * m.speedMult);
          zombies.push(m);
        }
        effects.push({ type:'text', x:p.x, y:p.y - 30, text:'召唤！', life:1000, maxLife:1000, color:'#ff90d0' });
      }
    }

    /* ---------- 回血 ---------- */
    if (p.regenBase > 0){
      p.regenTimer -= dt;
      if (p.regenTimer <= 0){
        p.regenTimer = 15000;
        const generalHere = zombies.some(function(z){ return z.key === 'black_general' && !z.dead; });
        if (!generalHere && p.healBlockTimer <= 0){
          let heal = p.regenBase;
          if (p.key === 'obsidian') heal = 1500 + p.maxHp * 0.1;
          /* 黑曜石堡垒坚果：每 15 秒回最大血量 10% + 2500 */
          if (p.obsidianFort) heal = p.maxHp * 0.1 + 2500;
          p.hp = Math.min(p.maxHp, p.hp + heal);
          effects.push({ type:'text', x:p.x, y:p.y-30, text:'+' + Math.floor(heal), life:1000, maxLife:1000, color:'#5cb85c' });
        }
      }
    }

    /* ---------- 曜辰坚果 ---------- */
    if (p.isYaochen){
      if (p.reviveCd > 0) p.reviveCd -= dt;

      /* 持续记录最近 4 秒血/盾滚动历史（环形数组快照，供护盾减半回滚） */
      p.snapClock = (p.snapClock || 0) + dt;
      if (!p.snapLog) p.snapLog = [];
      p.snapLog.push({ t: p.snapClock, hp: p.hp, shield: p.shield });
      while (p.snapLog.length && p.snapClock - p.snapLog[0].t > 4000) p.snapLog.shift();

      /* 开洞状态机：冷却 5 秒 → 生成黑洞 → 黑洞坍缩 → 再冷却 5 秒；
         黑洞尽量生成在正前方、朝僵尸一侧（右侧）；开洞瞬间获得 16000 护盾 */
      if (p.holeState === 'cooling'){
        p.holeTimer -= dt;
        if (p.holeTimer <= 0){
          p.shield = Math.max(p.shield, 16000);
          p.shieldCap = Math.max(p.shieldCap || 0, 16000);
          const bh = {
            x: p.x + 55,
            y: p.y,
            r: 22,
            baseR: 22,
            maxR: 160,
            life: spBuffs.yaoRuin ? 3375 : 4500,
            age: 0,
            absorbed: 0,
            absorbedDmg: 0,
                        owner: p,
            fromYaochen: true,
            fromCorn: false,
            maxed: false,
            lockTimer: 0
          };

          blackholes.push(bh);
          p.holeState = 'active';
          p.holeRef = bh;
          effects.push({ type:'text', x:p.x, y:p.y-30, text:'开洞！', life:1000, maxLife:1000, color:'#8080ff' });
        }
      }

      /* 护盾减少一半时触发：回滚到最近 4 秒前的血量+护盾快照，触发后进冷却（沿用 CD10000） */
      if (p.reviveCd <= 0 && p.prevShield > 0 && p.shield <= p.prevShield * 0.5){
        const snap = p.snapLog[0] || { hp: p.maxHp, shield: 0 };
        p.hp = snap.hp;
        p.shield = snap.shield;
        p.shieldCap = p.maxHp;
        p.reviveCd = 10000;
        effects.push({ type:'text', x:p.x, y:p.y-40, text:'回溯！', life:1200, maxLife:1200, color:'#8080ff' });
      }
      p.prevShield = p.shield;

      /* 坍缩：消耗 1/3 盾造成 3 倍伤害（每 2 秒一次），伤害吃召唤植物的力量加成 powerMult */
      if (p.shield > p.maxHp * 0.34){
        p.cornTimer = (p.cornTimer || 0) + dt;
        if (p.cornTimer >= 2000){
          p.cornTimer = 0;
          const use = p.shield / 3;
          p.shield -= use;
          const radius = 120;
          const pm = p.powerMult || 1;
          effects.push({ type:'circle', x:p.x, y:p.y, r:0, maxR:radius, life:400, maxLife:400, color:'#8080ff' });
          for (let i = 0; i < zombies.length; i++){
            const z = zombies[i];
            if (z.dead || z.isCharmed) continue;
            const d = Math.hypot(z.x - p.x, z.y - p.y);
            if (d < radius){
              const mult = z.biting ? 10 : 1;
              damageZombie(z, use * 3 * mult * pm, z.x, z.y, p.name, { trueDmg: true });
}
          }
        }
      } else {
        p.cornTimer = 0;
      }
      /* 明确不做：黑洞爆炸回血、超额衰减（brimMax 浮动上限），已移除 */
    }

        /* ---------- 太阳神 / 月亮神：召唤 ---------- */
    if (p.isSunGod || p.isMoonGod){
      const req = spBuffs.humanSun ? 15 : 30;
      if (p.shotsForSun >= req){
        p.shotsForSun = 0;

        const isNew = (p.isSunGod ? sunOrbLife : moonOrbLife) <= 0;
        if (p.isSunGod)  sunOrbLife  = 15000;
        if (p.isMoonGod) moonOrbLife = 15000;

        effects.push({
          type:'text',
          x:p.x,
          y:p.y-30,
          text:(p.isSunGod ? '太阳' : '月亮') + (isNew ? '召唤' : '续时'),
          life:1000,
          maxLife:1000,
          color:p.isSunGod ? '#ffaa00' : '#60a0ff'
        });
      }
    }


    /* ---------- 玄钢地刺 ---------- */
    if (p.isSpike){
      p.spikeTimer = (p.spikeTimer || 0) + dt;
      if (p.spikeTimer >= 500){
        p.spikeTimer = 0;
for (let i = 0; i < zombies.length; i++){
          const z = zombies[i];
          if (z.dead || z.isCharmed) continue;
          if (sameGrid(z, p)){
            damageZombie(z, p.damage * p.powerMult, z.x, z.y, p.name);
            damageZombie(z, p.damage * p.powerMult, z.x, z.y, p.name);
          }
        }
      }
      /* 离开本格挂 4 秒流血 */
      for (let i = 0; i < zombies.length; i++){
        const z = zombies[i];
        if (z.dead || z.isCharmed) continue;
        if (sameGrid(z, p)) z.bleeding = 4000;
      }
    }

    /* ---------- 超级冷寂寒冰菇：1 秒一发，前 200 层每层 +5% 攻速 ---------- */
    if (p.isAvalanche){
      const spdMul = 1 + 0.05 * Math.min(avalancheStacks, 200);
      const gap = Math.max(60, p.groupTime / spdMul);
      p.avalancheTimer = (p.avalancheTimer || 0) + dt;
      if (p.avalancheTimer >= gap){
        p.avalancheTimer -= gap;
        avalancheStrike(p);
      }
    }

    /* ---------- 超级冷寂毁灭菇：记录 ≥10 万，且贴脸 60px 或场上有任意领袖时锁定 ----------
       锁定后进入 5 秒蓄力；蓄力期间即使植株被咬死，也一定会把这一发打完。 */
    if (p.isSuperDoom && !doomPending && doomRecord >= DOOM_MIN_RECORD){
      let leaderHere = false, closeHere = false;
      for (let i = 0; i < zombies.length; i++){
        const z = zombies[i];
        if (z.dead || z.isCharmed) continue;
        if (z.leader) leaderHere = true;
        /* 啃咬接触判定是 p.r + z.r + 2（默认 56px），这里取 60px，保证先锁定再被咬 */
        if (Math.hypot(z.x - p.x, z.y - p.y) <= 60) closeHere = true;
        if (leaderHere || closeHere) break;
      }
      if (leaderHere || closeHere) beginDoomCharge(p);
    }

    /* ---------- 普通开火 ---------- */
    if (p.count > 0 && !p.isSpike){
      if (p.state === 'idle'){
        p.stateTimer -= dt;
        if (p.stateTimer <= 0) startGroup(p);
      } else if (p.state === 'firing'){
        p.stateTimer -= dt;
        let forcedRest = false;

        for (let qi = p.queue.length - 1; qi >= 0; qi--){
          const q = p.queue[qi];
          q.time -= dt;
          if (q.time > 0) continue;

          p.shotCount++;

          /* 大招判定 */
let prob = p.key.indexOf('super') >= 0 ? (0.02 + (p.ultBonus || 0) * 0.05) : 0;
          /* 大哥荣耀：只加 23% 大招概率（用户明确：概率不乘 3），伤害 ×3 在伤害段另算 */
          if (p.key.indexOf('super') >= 0 && hasGod) prob += 0.23;
          if (p.hasUlt && Math.random() < prob) startUlt(p);

          /* 大弹判定 */
          let isBig = false;
          if (p.hasBigShot){
            if (p.key === 'destroyer_super'){
              const limit = Math.max(1, 8 - (p.boomBonus || 0) * 2);
              isBig = (p.shotCount % limit === 0);
            } else if (p.emberShot){
              /* 究极毁灭机枪射手：默认每第 16 发；核能威慑改为每第 4 发 */
              isBig = spBuffs.doomNuke ? (p.shotCount % 4 === 0) : (p.shotCount % 16 === 0);
            } else {
              isBig = (p.shotCount % 16 === 0);
            }
          }

          if (isBig){
            const mult = (p.key.indexOf('super') >= 0 && hasGod) ? 3 : 1;
            /* 究极毁灭机枪射手的大毁灭菇子弹：5000（毁灭机枪 2500 的两倍） */
            const bigBase = p.emberShot ? 5000 : 2500;
            fireBullet(p, q.angle, bigBase * p.powerMult * mult, true, true, 'big');
            if (p.key !== 'destroyer_super' && !(p.emberShot && spBuffs.doomRest)){
              p.queue = [];
              p.state = 'idle';
              p.stateTimer = boughtOnce.charge ? 2000 : 4000;
              p.shotCount = 0;
              forcedRest = true;
              break;
            }
          } else {
            let bt = 'normal';
if (p.hasCharm) bt = 'charm';
            if (p.hasFire) bt = 'fire';
            if (p.hasIce) bt = 'ice';
            if (p.hasBlaze) bt = 'blaze';
            if (p.hasIron) bt = 'iron';
            if (p.isPoison) bt = 'poison';
            if (p.isSunGod) bt = 'sun';
            if (p.isMoonGod) bt = 'moon';
            if (p.isCorn) bt = 'corn';
            if (p.isVortex) bt = 'vortex';
            if (p.isHeartgrass) bt = Math.random() < 0.20 ? 'heart_soul' : 'heart_pearl';

            /* 火焰机枪 / 火焰超级机枪：紫火 / 黄火，单发伤害独立（吃自身力量与基因倍率） */
            let shotDmg = q.damage;
            if (p.key === 'fire' || p.key === 'fire_super'){
              const pBase = (p.key === 'fire') ? 0.75 : 0.25;
              const purpleChance = Math.min(1, pBase + 0.20 * (spBuffs.firePurple || 0));
              const purple = Math.random() < purpleChance;
              const baseDmg = (p.key === 'fire') ? (purple ? 3200 : 800) : (purple ? 3600 : 1200);
              shotDmg = baseDmg * (p.dmgRatio || 1);
              bt = purple ? 'fire_p' : 'fire_y';
            }

            fireBullet(p, q.angle, shotDmg, q.aoe, false, bt);

            /* 千涡穿阵：50% 概率二连发（第二发同角度、同伤害、同样无限穿透） */
            if (p.vortexDouble && Math.random() < 0.5){
              fireBullet(p, q.angle, q.damage, q.aoe, false, bt);
            }

            /* 太阳神 / 月亮神：普攻计数 */
            if (p.isSunGod || p.isMoonGod) p.shotsForSun++;

            /* 毒系：命中即叠蒜毒（子弹命中时处理，这里只计发数） */
          }
          p.queue.splice(qi, 1);
        }

        if (!forcedRest && p.queue.length === 0 && p.state === 'firing' && p.stateTimer <= 0){
          p.state = 'idle';
          let gap = (500 + Math.random() * 500) / p.speedMult;
          if (gap < MIN_ATTACK_GAP) gap = MIN_ATTACK_GAP;
          p.stateTimer = gap;
        }
      }
    }

    /* ---------- 大招 ---------- */
    if (p.ult){
      p.ultRemaining -= dt;
      p.ultFireTimer += dt;
      const ultGap = 1000 / (25 * p.speedMult);
let nearest = null;
      let nd = Infinity;
      for (let i = 0; i < zombies.length; i++){
        const z = zombies[i];
        if (z.dead || z.isCharmed) continue;
        const d = Math.hypot(z.x - p.x, z.y - p.y);
        if (d < nd){ nd = d; nearest = z; }
      }
      /* 精确打击：购买后可在设置切换散射/直射；直射取消 ±10° 散射，整束直瞄最近僵尸，子弹数量与散射完全一致（只改角度不增减发数） */
      const base = nearest ? Math.atan2(nearest.y - p.y, nearest.x - p.x) : 0;
      const mult = (p.key.indexOf('super') >= 0 && hasGod) ? 3 : 1;

      while (p.ultFireTimer >= ultGap){
        p.ultFireTimer -= ultGap;
        const direct = boughtOnce.precision && settings.ultDirect;
        const spread = direct ? 0 : (Math.random() * 2 - 1) * (10 * Math.PI / 180);

        let bt = 'ult_normal';
        let dmg = 80;
        if (p.key === 'cherry_super'){ bt = 'cherry'; dmg = 600; }
        else if (p.key === 'ice_super'){ bt = 'ice'; dmg = 160; }
        else if (p.key === 'destroyer_super'){ bt = 'normal'; dmg = 400; }
        else if (p.key === 'poison_super'){ bt = 'poison'; dmg = 180; }
        else if (p.key === 'blaze_super'){ bt = 'blaze'; dmg = 400; }
        else if (p.key === 'charm_super'){ bt = 'ult_charm'; dmg = 400; }
        else if (p.key === 'fire_super'){ bt = 'ult_fire'; dmg = 500; }
        else if (p.key === 'iron_gunner_super'){ bt = 'iron'; dmg = 800; }
        else {
          const r = Math.random();
          if (r < 0.25){ bt = 'ult_normal'; dmg = 80; }
else if (r < 0.5){ bt = 'ult_charm'; dmg = 30; }
          else if (r < 0.75){ bt = 'ult_fire'; dmg = 40; }
          else { bt = 'ult_ice'; dmg = 30; }
        }

        fireBullet(p, base + spread, dmg * p.powerMult * mult, false, false, bt);

        if (p.key === 'destroyer_super'){
          p.shotCount++;
          const limit = Math.max(1, 8 - (p.boomBonus || 0) * 2);
          if (p.shotCount % limit === 0){
            fireBullet(p, base + spread, 2500 * p.powerMult * mult, true, true, 'big');
          }
        }
      }

      if (p.ultRemaining <= 0){
        p.ult = false;
        p.ultFireTimer = 0;
        p.shotCount = 0;
        p.stateTimer = boughtOnce.charge ? 250 : 500;
      }
    }
  }
}
/* ==================== 冰冻（修复版） ==================== */
/* 舞王巡演车在场光环：全屏所有僵尸免疫寒冷和冻结 */
function stageCarAura(){ return zombies.some(function(o){ return o.stageCar && !o.dead; }); }

function applyFreeze(z, dur, power){
  if (z.immuneCold || stageCarAura()) return;          /* 免疫寒冷（冰冻）者不被冻结 */
  z.freezeTimer = dur || (shopBuffs.iceBreak >= 1 ? 6000 : 4000);
  z.freezeVal = 0;
  z.freezeCount = (z.freezeCount || 0) + 1;
  effects.push({ type:'text', x:z.x, y:z.y-40, text:'冰冻！', life:1000, maxLife:1000, color:'#60a0ff' });

  if (hasZero && z.freezeCount % 2 === 0){
effects.push({ type:'circle', x:z.x, y:z.y, r:0, maxR:100, life:500, maxLife:500, color:'#60a0ff' });
    for (let i = 0; i < zombies.length; i++){
      const o = zombies[i];
      if (o.dead || o.isCharmed) continue;
      if (Math.hypot(o.x - z.x, o.y - z.y) < 100){
        damageZombie(o, 5000 * (power || powerMult('ice_super')), o.x, o.y, '绝对零度', { trueDmg: true, ice: true });
      }
    }
  }
}

function addFreezeValue(z, amount){
  if (z.immuneCold || stageCarAura()) return;          /* 免疫寒冷（冰冻）者不叠值 */
  if (z.freezeTimer > 0) return;      /* 冻结中不叠值 */
  const res = z.leader ? 0.5 : 1;     /* 黑将军减速抗性 50% */
  z.freezeVal += amount * res;

  const lv = getBuff('ice_super', 'freezeLv');
  /* 破冰者：每级阈值 -100，满 2 级全部锁 80 */
  const ib = shopBuffs.iceBreak;
  let t1 = (ib >= 2) ? 80 : Math.max(60, 120 - lv * 15 - ib * 100);
  let t2 = (ib >= 2) ? 80 : Math.max(60, 250 - lv * 15 - ib * 100);
  let t3 = (ib >= 2) ? 80 : Math.max(60, 500 - lv * 15 - ib * 100);
  let t4 = (ib >= 2) ? 80 : Math.max(60, 1000 - lv * 15 - ib * 100);
  let t5 = (ib >= 2) ? 80 : Math.max(60, 2000 - lv * 15 - ib * 100);

  /* 从小到大顺序判定，达到哪级就定身哪级，绝不再提前抬高阈值 */
  if (z.freezeVal >= t5)      applyFreeze(z);
  else if (z.freezeVal >= t4) applyFreeze(z);
  else if (z.freezeVal >= t3) applyFreeze(z);
  else if (z.freezeVal >= t2) applyFreeze(z);
else if (z.freezeVal >= t1) applyFreeze(z);
}

/* ==================== 霜印冰蕊 ==================== */
/* 霜印：每层让目标受到的冰系伤害 +15%（透骨霜寒 50%）；基础上限 6 层，霜印无涯移除上限；持续 12 秒 */
function frostPerLayer(){ return spBuffs.frostPen50 ? 0.50 : 0.15; }
function frostMarkCap(){ return spBuffs.frostNoCap ? Infinity : 6; }
function frostMarkAdd(z, n){
  if (!z || z.dead || z.isCharmed) return;
  const cap = frostMarkCap();
  z.frostMark = Math.min(cap, (z.frostMark || 0) + n);
  z.frostTimer = 12000;
  if (!z.frostNotified){
    z.frostNotified = true;
    effects.push({ type:'text', x:z.x, y:z.y-40, text:'霜印', life:900, maxLife:900, color:'#90d0ff' });
  }
}

/* ==================== 超级冷寂寒冰菇 ==================== */
/* 极寒之力：每层 +8% 伤害（无上限）；前 200 层每层 +5% 攻速、+5% 溅射范围；每 10 层溅射冻结值 +5 */
function avalancheBonus(){
  return 1 + 0.08 * avalancheStacks;
}
function avalancheHitOne(z, base, pm, forceFreezeMs, addValue){
  let d = base;
  if (z.freezeTimer > 0) d *= spBuffs.absoluteZero ? 16 : 4;  /* 冰系结算：冻结中 ×4，绝对零度 ×16 */
  if (z.blazeTimer > 0){ z.blazeTimer = 0; z.blazeNotified = false; }
  if (z.fireTimer > 0) z.fireTimer = 0;
  damageZombie(z, d, z.x, z.y, '超级冷寂寒冰菇', { ice:true });
  if (z.dead || z.immuneCold || stageCarAura()) return;

  if (addValue > 0) addFreezeValue(z, addValue);
  if (forceFreezeMs > 0 && z.freezeTimer <= 0) applyFreeze(z, forceFreezeMs, pm);
  z.slowTimer = Math.max(z.slowTimer, 5000);
}
function avalancheStrike(p){
  const range = spBuffs.avalancheFull ? Infinity : 260;
  let nearest = null, nd = Infinity;
  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    if (z.dead || z.isCharmed) continue;
    const d = Math.hypot(z.x - p.x, z.y - p.y);
    if (d <= range && d < nd){ nd = d; nearest = z; }
  }
  if (!nearest) return;   /* 索敌范围内没有目标就不出手，也不计数 */

  p.avalancheHits = (p.avalancheHits || 0) + 1;
  const pm = p.powerMult || 1;
  const base = p.damage * avalancheBonus();
  const splashR = 75 * (1 + 0.05 * Math.min(avalancheStacks, 200)) * (boughtOnce.explosive ? 1.5 : 1);
  const freezeAdd = 30 + Math.floor(avalancheStacks / 10) * 5;

  /* 直击：冻结 2 秒 + 溅射 */
  avalancheHitOne(nearest, base, pm, 2000, freezeAdd);
  effects.push({ type:'circle', x:nearest.x, y:nearest.y, r:0, maxR:splashR, life:350, maxLife:350, color:'#a0e0ff' });
  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    if (z.dead || z.isCharmed || z === nearest) continue;
    if (Math.hypot(z.x - nearest.x, z.y - nearest.y) < splashR){
      avalancheHitOne(z, base, pm, 0, freezeAdd);
    }
  }

  /* 每 50 次攻击：寒冰毁灭菇爆发——全场灰烬 18000 + 冻结 3 秒 */
  if (p.avalancheHits % 50 === 0){
    const ash = 18000 * pm * avalancheBonus();
    effects.push({ type:'text', x:p.x, y:p.y-40, text:'极寒爆发！', life:1400, maxLife:1400, color:'#a0e0ff' });
    for (let i = 0; i < zombies.length; i++){
      const z = zombies[i];
      if (z.dead || z.isCharmed) continue;
      damageZombie(z, ash, z.x, z.y, p.name, { ash:true });
      if (!z.dead) applyFreeze(z, 3000, pm);
    }
  }

  /* 每 10 次攻击：叠 1 层极寒之力（无上限） */
  if (p.avalancheHits % 10 === 0){
    avalancheStacks++;
    effects.push({ type:'text', x:p.x, y:p.y-40, text:'极寒之力 +1（' + avalancheStacks + ' 层）', life:1000, maxLife:1000, color:'#80ffc0' });
  }
}

/* ==================== 超级冷寂毁灭菇 ==================== */
/* 记录值 ≥10 万，且（僵尸贴脸约 50px 内 或 场上存在任意领袖）时爆发：
   贴脸判定实际取 60px（啃咬接触为 56px，取 60px 保证先爆发再被咬）；
   全屏灰烬 = 记录 ×3 ×（冰封千里 +200%）；
   每只僵尸再吃该灰烬 ×20%（悬冰百丈 → ×50%）真伤；
   灰烬吃冰冻增伤；放完记录清零。 */
function superDoomTotalHp(z){
  let t = z.hp + (z.leaderArmor || 0);
  for (let i = 0; i < z.layers.length; i++) t += Math.max(0, z.layers[i].hp);
  return t;
}
function superDoomPickTarget(){
  let best = null, bestHp = -1;
  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    if (z.dead || z.isCharmed) continue;
    const t = superDoomTotalHp(z);
    if (t > bestHp){ bestHp = t; best = z; }
  }
  return best;
}
function beginDoomCharge(p){
  if (doomPending) return;
  const target = superDoomPickTarget();
  doomPending = {
    timer: DOOM_WINDUP,
    x: p.x,
    y: p.y,
    name: p.name,
    powerMult: p.powerMult || 1,
    rec: doomRecord,
    target: target
  };
  if (target){
    effects.push({ type:'text', x:target.x, y:target.y-48, text:'锁定！', life:DOOM_WINDUP, maxLife:DOOM_WINDUP, color:'#ffffff' });
  }
  effects.push({ type:'text', x:p.x, y:p.y-42, text:'蓄力 5 秒…', life:DOOM_WINDUP, maxLife:DOOM_WINDUP, color:'#b0e8ff' });
}

/* 蓄力计时独立于植株存活：植株被咬死也不取消，5 秒后照样出手 */
function updateDoomPending(dt){
  if (!doomPending) return;
  doomPending.timer -= dt;
  if (doomPending.timer > 0) return;
  const pending = doomPending;
  doomPending = null;
  try {
    superDoomBurst(pending);
  } catch(err){
    console.error('超级冷寂毁灭菇爆发异常', err);
  }
}

function superDoomBurst(p){
  const rec = Math.max(doomRecord, p.rec || 0);
  /* 先清零，避免中途异常导致下一帧反复触发、满屏重复文字把循环拖死 */
  doomRecord = 0;
  const ashMul = spBuffs.avalancheFull ? 3 : 1;
  const truePct = spBuffs.avalancheHundred ? 0.5 : 0.2;
  const ashBase = rec * 3 * ashMul;
  const pm = p.powerMult || 1;

  const target = (p.target && !p.target.dead) ? p.target : superDoomPickTarget();
  effects.push({ type:'text', x:p.x, y:p.y-42, text:'冷寂·全屏毁灭！', life:1600, maxLife:1600, color:'#b0e8ff' });

  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    if (z.dead || z.isCharmed) continue;
    let d = ashBase;
    if (z.freezeTimer > 0) d *= (spBuffs.absoluteZero ? 16 : 4);   /* 灰烬吃冰冻增伤 */
    damageZombie(z, d, z.x, z.y, p.name, { ash:true });
    if (!z.dead) damageZombie(z, d * truePct, z.x, z.y, p.name, { trueDmg:true });
    effects.push({ type:'circle', x:z.x, y:z.y, r:0, maxR:Math.max(40, z.r + 20), life:450, maxLife:450, color:'#b0e8ff' });
  }

  /* 优先索敌：锁定（血量 + 防具）最高的僵尸，冰冻 1 秒 */
  if (target && !target.dead){
    if (!target.immuneCold && !stageCarAura() && target.freezeTimer <= 0) applyFreeze(target, 1000, pm);
    effects.push({ type:'text', x:target.x, y:target.y-48, text:'冻结！', life:1100, maxLife:1100, color:'#ffffff' });
  }
}
function superDoomDeath(p){
  let maxSum = 0;
  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    if (z.dead || z.isCharmed) continue;
    maxSum += z.maxHp;
  }
  let ash = 500000 + maxSum * 0.5;
  if (spBuffs.avalancheFull) ash *= 3;   /* 冰封千里：灰烬 +200% */
  effects.push({ type:'text', x:p.x, y:p.y-42, text:'亡语·冷寂终焉！', life:1600, maxLife:1600, color:'#b0e8ff' });
  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    if (z.dead || z.isCharmed) continue;
    damageZombie(z, ash, z.x, z.y, p.name, { ash:true });
  }
}

/* ==================== 蚀心瘴草 ==================== */
function heartSealBurst(z, b, stacks){
  const yin = spBuffs.heartYinluo, cap = yin ? 2 : 3, pm = b.pm || 1;
  const base = yin ? 4000 : 2000, pct = yin ? 0.10 : 0.05;
  let pending = stacks;
  while (pending >= cap){
    damageZombie(z, base * pm + pct * z.maxHp, z.x, z.y, b.sourceName, { trueDmg:true });
    if (z.dead) return 0;
    pending = pending - cap;
  }
  return pending;
}
function heartSealCheck(z, b){
  const cap = spBuffs.heartYinluo ? 2 : 3;
  if (z.heartSeal < cap) return;
  let rem = heartSealBurst(z, b, z.heartSeal);
  if (z.dead) return;
  z.heartSeal = rem;
  const yin = spBuffs.heartYinluo;
  const r = Math.random();
  let ns = 0;
  if (yin){ if (r < 0.20) ns = 6; else if (r < 0.50) ns = 5; else ns = 4; }
  else { if (r < 0.10) ns = 4; else if (r < 0.30) ns = 3; else if (r < 0.60) ns = 2; else ns = 1; }
  z.heartSeal = heartSealBurst(z, b, ns);
}
function heartPearlBurst(z, b){
  const pm = b.pm || 1;
  const dmg = (1000 + 10 * (b.baseAtk || 0)) * pm;
  effects.push({ type:'circle', x:z.x, y:z.y, r:0, maxR:50, life:350, maxLife:350, color:'#c060ff' });
  for (let i = 0; i < zombies.length; i++){
    const o = zombies[i];
    if (o.dead || o.isCharmed) continue;
    if (Math.hypot(o.x - z.x, o.y - z.y) < 50) damageZombie(o, dmg, o.x, o.y, b.sourceName);
  }
}

/* ==================== 火焰 / 赤焰 公共判定 ==================== */
/* 黄火、紫火、普通火焰、火焰大招都算火焰类（命中都挂燃烧；百步穿杨后都附加红温） */
function isFireBullet(t){
  return t === 'fire' || t === 'ult_fire' || t === 'fire_p' || t === 'fire_y';
}
/* 红温爆炸：死亡连环尸爆与「烈火燎原」共用同一套
   百步穿杨 → 爆炸伤害 ×20；先给 50px 内挂红温，再结算（挂上后吃 1.6 倍） */
function blazeBurst(z, src){
  effects.push({ type:'circle', x:z.x, y:z.y, r:0, maxR:50, life:350, maxLife:350, color:'#ff6020' });
  const near = [];
  for (let i = 0; i < zombies.length; i++){
    const o = zombies[i];
    if (o.dead || o.isCharmed || o === z) continue;
    if (Math.hypot(o.x - z.x, o.y - z.y) < 50) near.push(o);
  }
  near.forEach(function(o){
    o.blazeTimer = 9999999;
    if (!o.blazeNotified){
      o.blazeNotified = true;
      effects.push({ type:'text', x:o.x, y:o.y-40, text:'红温', life:1000, maxLife:1000, color:'#ff4500' });
    }
  });
  const base = 2000 * (spBuffs.blazePierce ? 20 : 1);
  near.forEach(function(o){
    damageZombie(o, base * (o.blazeTimer > 0 ? 1.6 : 1), o.x, o.y, src || '红温爆炸');
  });
}

/* ==================== 子弹命中 ==================== */
function onBulletHit(b, z){
  if (!z || z.dead || z.isCharmed) return;

  /* 烈火燎原：任意攻击命中红温僵尸，立刻触发一次同款红温爆炸（不伤主目标） */
  if (spBuffs.blazeRampage && z.blazeTimer > 0) blazeBurst(z, b.sourceName);
  if (z.dead) return;

  let dmg = b.damage;
    const isIce = (b.type === 'ice' || b.type === 'ult_ice');

  /* ---- 寒冷：冻结中伤害 ×4，绝对零度 ×16 ---- */
  if (isIce){
    if (z.freezeTimer > 0){
      dmg *= spBuffs.absoluteZero ? 16 : 4;
    }

    if (z.blazeTimer > 0){ z.blazeTimer = 0; z.blazeNotified = false; }
    if (z.fireTimer > 0) z.fireTimer = 0;
    /* 冰弹清掉燃烧层数（与红温同样被冰弹清除） */
    if (z.burnStack > 0) z.burnStack = 0;
    if (!z.immuneCold && !stageCarAura()){
      addFreezeValue(z, 20);
      z.slowTimer = 5000;
      if (!z.slowNotified){
        z.slowNotified = true;
        effects.push({ type:'text', x:z.x, y:z.y-40, text:'进入减速', life:1000, maxLife:1000, color:'#60a0ff' });
      }
    }
  }

  /* ---- 火焰：挂标记 + 燃烧层数（紫火/黄火都算，永久持续，封顶 10 层） ---- */
  if (isFireBullet(b.type)){
    if (z.freezeTimer > 0){ z.freezeTimer = 0; z.freezeVal = 0; }
    z.fireTimer = 1000;
    z.burnStack = Math.min(10, (z.burnStack || 0) + 1);
    /* 百步穿杨：火焰类子弹也能附加红温 */
    if (spBuffs.blazePierce && !z.immuneBlaze){
      z.blazeTimer = 9999999;
      if (!z.blazeNotified){
        z.blazeNotified = true;
        effects.push({ type:'text', x:z.x, y:z.y-40, text:'红温', life:1000, maxLife:1000, color:'#ff4500' });
      }
    }
  }

  /* ---- 赤焰：红温 ---- */
  if (b.type === 'blaze' && !z.immuneBlaze){
    z.blazeTimer = 9999999;
    if (!z.blazeNotified){
      z.blazeNotified = true;
      effects.push({ type:'text', x:z.x, y:z.y-40, text:'红温', life:1000, maxLife:1000, color:'#ff4500' });
}
  }

  /* ---- 火焰溅射：已取消（火焰机枪改紫火/黄火单体灰烬伤害） ---- */

  /* ---- 魅惑：基础 5% 召唤；魅惑精通每级 +5%，封顶 50% ---- */
  if (b.type === 'charm' || b.type === 'ult_charm'){
    if (!z.immuneCharm){
      const charmProb = Math.min(0.5, 0.05 + 0.05 * (shopBuffs.charmMastery || 0));
      if (Math.random() < charmProb){
        const cz = makeZombieObj('charmed', z.x + (Math.random() - 0.5) * 30, z.y + (Math.random() - 0.5) * 30);
        cz.maxHp *= (1 + 0.05 * (round - 1));
        cz.hp = cz.maxHp;
        cz.biteDmg = 50 * (1 + 0.1 * (round - 1));
        zombies.push(cz);
      }
    }
  }

  /* ---- 毒系：每次命中 +1 层蒜毒 ----
     满 5 层进中毒（每秒 20 × 层数，见 updateZombies）；
     蒜毒 ≥30 层后，每只僵尸单独记受击次数，每 20 次召一个毒瘴，召完该僵尸计数清零 */
  if (b.type === 'poison' && !z.immunePoison){
    const cap = poisonStackCap();
    z.poisonStack = Math.min(cap, (z.poisonStack || 0) + 1);
    if (z.poisonStack >= 30){
      z.poisonHit = (z.poisonHit || 0) + 1;
      if (z.poisonHit >= 20){
        z.poisonHit = 0;
        spawnPoisonCloud(z, b.sourceName);
      }
    }
  }

  /* ---- 究极毁灭机枪射手：余烬弹 ----
     命中挂 3 秒余烬标记；寒冷→追加冻结 1 秒且本次 ×4/×16；红温→本次转等量红温爆炸（半径 100，不伤主目标）；
     蒜毒→追加 400 × 蒜毒层数；对护甲层伤害 ×1.5（由 damageZombie 的 armorMul 处理） */
  if (b.ember){
    z.emberTimer = 3000;

    if (z.freezeTimer > 0){
      dmg = dmg * (spBuffs.absoluteZero ? 16 : 4);
      z.freezeTimer = Math.max(z.freezeTimer, 1000);
    }

    if (z.blazeTimer > 0 && !z.immuneBlaze){
      const boom = dmg;
      let hit = false;
      for (let i = 0; i < zombies.length; i++){
        const o = zombies[i];
        if (o.dead || o.isCharmed || o === z) continue;
        if (Math.hypot(o.x - z.x, o.y - z.y) < 100){
          if (!o.immuneBlaze) o.blazeTimer = 9999999;
          damageZombie(o, boom, o.x, o.y, b.sourceName);
          hit = true;
        }
      }
      if (hit) effects.push({ type:'circle', x:z.x, y:z.y, r:0, maxR:100, life:400, maxLife:400, color:'#ff6020' });
      dmg = 0;
    }

    if (z.poisonStack > 0){
      dmg += 400 * (b.pm || 1) * z.poisonStack;
    }
  }

  /* ---- 卷涡弩炮：命中原地生成螺旋，最多 5 个 ---- */
  if (b.type === 'vortex'){
    if (spirals.length < 5) spirals.push({ x:b.x, y:b.y, r:40, life:2000, tick:0, dmg: b.spiralDmg || 100, fast: !!b.spiralFast, src:b.sourceName, pm:b.pm || 1 });
  }

  /* ---- 蚀心瘴草：瘴珠 / 瘴魄 / 瘴印 ---- */
  if (b.isHeartgrass){
    z.heartOwnerName = b.sourceName;
    const sealCap = spBuffs.heartYinluo ? 2 : 3;
    if (b.type === 'heart_pearl'){
      if (z.heartDu > 0){ heartPearlBurst(z, b); z.heartDu = 0; }
      else z.heartDu = 1;
    } else {
      /* 带瘴敌人下次被本植物（任意子弹）打中立即毒爆 */
      if (z.heartDu > 0){ heartPearlBurst(z, b); z.heartDu = 0; }
    }
    if (b.type === 'heart_soul'){
      z.heartMark = Math.min(10, z.heartMark + 1);
      z.heartSeal = Math.min(sealCap, z.heartSeal + 1);
    }
    const sealChance = spBuffs.heartYinluo ? 0.20 : 0.075;
    if (Math.random() < sealChance){
      z.heartSeal = Math.min(sealCap, z.heartSeal + 1);
    }
    heartSealCheck(z, b);
  }

  /* ---- 玉米：75% 黄油 / 25% 黑洞 ---- */
  if (b.type === 'corn'){
    if (Math.random() < 0.75){
      if (!z.giant && !z.leader && !z.layers.length && !z.immuneButter){
        z.hp = Math.max(1, Math.floor(z.hp * 0.7));
        effects.push({ type:'text', x:z.x, y:z.y-40, text:'黄油！', life:1000, maxLife:1000, color:'#ffff60' });
      }
    } else {
      blackholes.push({
        x: b.x, y: b.y, r: 22, baseR: 22, maxR: 160,
        life: 4500, age: 0, absorbed: 0, absorbedDmg: 0,
        owner: null, fromYaochen: false, fromCorn: true, maxed: false, lockTimer: 0
      });
    }
  }

  /* ---- 太阳神：每次命中僵尸 +200 阳光 ---- */
  if (b.type === 'sun'){
    sun += 200;
  }

  /* ---- 太阳神：阳光溢出转伤害 ---- */
  if (b.type === 'sun' && sun > SUN_CAP){
    const ded = Math.min(sun - SUN_CAP, 1000);
    sun -= ded;
    dmg += ded * 10;
  }

  /* ---- 黑将军禁疗：治疗转反伤（这里体现为回复无效，见 loop） ---- */
  damageZombie(z, dmg, b.x, b.y, b.sourceName, { crit: b.crit, pierceArmor: b.pierce, armorMul: b.ember ? 1.5 : 1, ice: isIce, ash: (b.type === 'fire_p' || b.type === 'fire_y') });

  /* ---- 铁豆击退：基础 5%，重击每层 +5%，封顶 50%；命中后沿子弹前进方向把僵尸往后推 10px（不直接击杀）；
     被推出屏幕的普通僵尸直接抹除；究极小鬼国王已免疫击退、不进此分支 ---- */
  const kbAllowed = (!z.leader || z.impKing || z.impKingEscape) && !z.immuneKnockback && !z.isDummy;
  if (b.knockback && !z.dead && kbAllowed){
    const kbProb = Math.min(0.5, 0.05 + 0.05 * (shopBuffs.heavyHit || 0));
    if (Math.random() < kbProb){
      /* 沿子弹前进方向把僵尸往后推 10px */
      let kbx = b.vx, kby = b.vy;
      const kbl = Math.hypot(kbx, kby) || 1;
      z.x += kbx / kbl * 10;
      z.y += kby / kbl * 10;
      effects.push({ type:'text', x:z.x, y:z.y - 40, text:'击退！', life:1000, maxLife:1000, color:'#d8dde4' });
      /* 出屏抹除；究极小鬼国王已免疫击退、不会进入此分支，外逃出屏由自身逻辑重生金鸡游艇国王 */
      const ka = arena();
      const out = z.x - z.r < ka.x || z.x + z.r > ka.x + ka.w || z.y - z.r < ka.y || z.y + z.r > ka.y + ka.h;
      if (out) z.dead = true;
    }
  }

  /* ---- AOE ---- */
  if (b.aoe || b.big || b.type === 'cherry'){
    const radius = (b.big ? 100 : 70) * (boughtOnce.explosive ? 1.5 : 1);
    let aoeDmg = b.damage;
    if (hasForce && b.sourceName && b.sourceName.indexOf('樱桃') >= 0) aoeDmg *= 4;
effects.push({
      type:'circle', x:b.x, y:b.y, r:0, maxR:radius,
      life:350, maxLife:350, color: b.big ? '#c080ff' : (b.color || '#ff6060')
    });

    for (let i = 0; i < zombies.length; i++){
      const o = zombies[i];
      if (o === z || o.dead || o.isCharmed) continue;
      if (Math.hypot(o.x - b.x, o.y - b.y) < radius){
        let sd = aoeDmg;
                if (isIce && o.freezeTimer > 0) sd *= spBuffs.absoluteZero ? 16 : 4;

        damageZombie(o, sd, o.x, o.y, b.sourceName, isIce ? { ice:true } : undefined);
        if (isIce) addFreezeValue(o, 20);
      }
    }
  }

  /* ---- 霜印冰蕊：命中挂霜印（主目标 +1，周围 80px 各 +1；冻结目标追加 2 层） ---- */
  if (b.frostMark){
    frostMarkAdd(z, 1);
    for (let i = 0; i < zombies.length; i++){
      const o = zombies[i];
      if (o === z || o.dead || o.isCharmed) continue;
      if (Math.hypot(o.x - z.x, o.y - z.y) < 80) frostMarkAdd(o, 1);
    }
    if (z.freezeTimer > 0) frostMarkAdd(z, 2);
  }
}

/* ==================== 蒜毒 / 毒瘴 ==================== */
/* 蒜毒层数上限：基础 30；蒜毒骤发 I → 60；II → 无上限 */
function poisonStackCap(){
  if (spBuffs.garlicBurst >= 2) return Infinity;
  if (spBuffs.garlicBurst >= 1) return 60;
  return 30;
}
/* 场上毒系里力量加成最高的那株（中毒 DOT 吃它的力量） */
function bestPoisonPowerPlant(){
  let best = null;
  for (let i = 0; i < plants.length; i++){
    const p = plants[i];
    if (p.hp <= 0 || !p.isPoison) continue;
    if (!best || (p.powerMult || 1) > (best.powerMult || 1)) best = p;
  }
  return best;
}
/* 场上毒系里单发伤害最高的那株（毒瘴每跳吃它的单发伤害） */
function bestPoisonDamagePlant(){
  let best = null;
  for (let i = 0; i < plants.length; i++){
    const p = plants[i];
    if (p.hp <= 0 || !p.isPoison) continue;
    if (!best || (p.damage || 0) > (best.damage || 0)) best = p;
  }
  return best;
}

/* 毒瘴：初始 1 层 / 半径 50；每多一层 +5px；合并只加半径不加层；上限 400px */
const POISON_CLOUD_MAX_R = 400;
function poisonCloudMax(){ return spBuffs.poisonCloudBind ? 3 : 2; }

function spawnPoisonCloud(z, src){
  /* 120px 内已有毒瘴：并入（层数不变，半径 +20） */
  const near = poisons.find(function(c){ return Math.hypot(c.x - z.x, c.y - z.y) < 120; });
  if (near){
    near.r = Math.min(POISON_CLOUD_MAX_R, near.r + 20);
    return;
  }

  /* 已到上限：并入最近的那个（层数不变，半径 +50） */
  if (poisons.length >= poisonCloudMax()){
    let best = null, bd = Infinity;
    for (let i = 0; i < poisons.length; i++){
      const c = poisons[i];
      const d = Math.hypot(c.x - z.x, c.y - z.y);
      if (d < bd){ bd = d; best = c; }
    }
    if (best) best.r = Math.min(POISON_CLOUD_MAX_R, best.r + 50);
    return;
  }

  poisons.push({
    x: z.x,
    y: z.y,
    r: 50,
    stacks: 1,
    tick: 0,
    src: src || '毒瘴'
  });
}

function updatePoisons(dt){
  /* 毒瘴缠身：结算 1.5 秒 → 0.5 秒、伤害 ×2、上限 2 → 3 */
  const interval = spBuffs.poisonCloudBind ? 500 : 1500;
  const dmgMul = spBuffs.poisonCloudBind ? 2 : 1;

  for (let i = poisons.length - 1; i >= 0; i--){
    const c = poisons[i];
    c.tick += dt;

    /* 范围内是否有僵尸 */
    let hasZ = false;
    for (let j = 0; j < zombies.length; j++){
      const z = zombies[j];
      if (z.dead || z.isCharmed) continue;
      if (Math.hypot(z.x - c.x, z.y - c.y) < c.r){
        hasZ = true;
        break;
      }
    }
    /* 范围内无僵尸：毒瘴立即消失 */
    if (!hasZ){
      poisons.splice(i, 1);
      continue;
    }

    if (c.tick >= interval){
      c.tick = 0;
      /* 伤害 = 30 × 层数 + 0.8 × 场上毒系单发伤害最高者的伤害；余烬目标再 ×1.2 */
      const best = bestPoisonDamagePlant();
      const ownDmg = best ? (best.damage || 0) : 0;
      const base = (30 * c.stacks + 0.8 * ownDmg) * dmgMul;
      const srcName = best ? best.name : '毒瘴';
      for (let j = 0; j < zombies.length; j++){
        const z = zombies[j];
        if (z.dead || z.isCharmed) continue;
        if (Math.hypot(z.x - c.x, z.y - c.y) < c.r){
          damageZombie(z, z.emberTimer > 0 ? base * 1.2 : base, z.x, z.y, srcName);
        }
      }
    }
  }
}

/* ==================== 卷涡弩炮螺旋 ==================== */
function updateSpirals(dt){
  for (let i = spirals.length - 1; i >= 0; i--){
    const s = spirals[i];
    s.life -= dt;
    if (s.life <= 0){ spirals.splice(i, 1); continue; }
    s.tick += dt;
    /* 每 0.02 秒一跳（狂澜万丈：0.01 秒一跳）；余数保留，避免每帧丢弃零点几毫秒导致实际间隔被拉长 */
    const tickMs = s.fast ? 10 : 20;
    while (s.tick >= tickMs){
      s.tick -= tickMs;
      for (let j = 0; j < zombies.length; j++){
        const z = zombies[j];
        if (z.dead || z.isCharmed) continue;
        /* 判定「僵尸身体与螺旋圆相交」，而不是僵尸中心必须在圆内：
           子弹是在僵尸外壳处命中的，中心距命中点本来就是 z.r+7，只判中心必然打空 */
        if (Math.hypot(z.x - s.x, z.y - s.y) < s.r + z.r){
          damageZombie(z, s.dmg * s.pm, z.x, z.y, s.src);
        }
      }
    }
  }
}

/* ==================== 黑洞 ==================== */
function updateBlackholes(dt){
  for (let i = blackholes.length - 1; i >= 0; i--){
        const bh = blackholes[i];

    /* 玉米·万劫不复：持续 +50%（只加一次） */
    if (bh.fromCorn && spBuffs.cornRuin && !bh.durationBoosted){
      bh.durationBoosted = true;
      bh.life *= 1.5;
    }

    bh.life -= dt;
    bh.age += dt;

    /* 每存在 1 秒爆炸伤害：玉米 +4%，金蛋 +6% */
    bh.ageBonus = 0;
    if (bh.fromCorn && spBuffs.cornRuin) bh.ageBonus += 0.04 * (bh.age / 1000);
    if (bh.fromYaochen && spBuffs.yaoRuin) bh.ageBonus += 0.06 * (bh.age / 1000);


    /* 成长：吸弹越多越大，最大 8 倍 */
    bh.r = Math.min(bh.baseR * 8, bh.baseR + bh.absorbed * 0.6);

    /* 玉米·万劫不复：吸附半径 +25 */
    bh.pullR = (bh.fromCorn && spBuffs.cornRuin) ? (bh.r + 25) : bh.r;

    /* 玉米·无尽贪婪：转化率 120% */
    bh.convertRate = (bh.fromCorn && spBuffs.cornGreed) ? 1.2 : 1.0;

    /* 牵引 + 减速 */
    let nearCount = 0;
    for (let j = 0; j < zombies.length; j++){
      const z = zombies[j];
      if (z.dead || z.isCharmed) continue;
      const d = Math.hypot(z.x - bh.x, z.y - bh.y);
      if (d < (bh.pullR || bh.r)){
        nearCount++;
        if (z.freezeTimer <= 0){
          const ang = Math.atan2(bh.y - z.y, bh.x - z.x);
          let pull = (bh.fromCorn && spBuffs.cornRuin) ? 20 : 10;
          if (z.leader) pull *= 0.5;
          z.x += Math.cos(ang) * pull * dt / 1000;
          z.y += Math.sin(ang) * pull * dt / 1000;
        }
        z.slowTimer = Math.max(z.slowTimer, 200);
        const slowCap = (bh.fromCorn && spBuffs.cornRuin) ? 0.9 : 0.8;
        const slowPct = Math.min(slowCap, 0.25 + (bh.r / bh.baseR) * 0.1);
        z.slowMult = z.leader ? (1 - slowPct * 0.5) : (1 - slowPct);
        z.slowNotified = true;
      }
    }
    if (nearCount === 0) bh.life = Math.max(bh.life, 0);

        /* 体型已达上限：强制 10 秒倒计时，吸弹不再延长 */
    if (bh.maxed){
      bh.lockTimer -= dt;
      if (bh.lockTimer <= 0) bh.life = 0;
    }

    /* 吸子弹：同时吸收我方子弹与僵尸方子弹（铁豆等） */
    const absorbBullet = function(b){
      if (b.dead) return;
      if (Math.hypot(b.x - bh.x, b.y - bh.y) < bh.r){
        bh.absorbed++;
        bh.absorbedDmg += b.damage * (bh.convertRate || 1);
        b.dead = true;

        if (!bh.maxed){
          bh.life = Math.min(10000, bh.life + 100);
          /* 长到 8 倍体型 → 锁死，最多再待 10 秒 */
          if (bh.r >= bh.baseR * 8 - 0.01){
            bh.maxed = true;
            bh.lockTimer = 10000;
            bh.life = Math.min(bh.life, 10000);
            effects.push({
              type:'text', x:bh.x, y:bh.y - bh.r - 12,
              text:'已达上限', life:1000, maxLife:1000, color:'#ffcc33'
            });
          }
        }
      }
    };
    for (let bi = 0; bi < bullets.length; bi++) absorbBullet(bullets[bi]);
    for (let bi = 0; bi < enemyBullets.length; bi++) absorbBullet(enemyBullets[bi]);


    /* 坍缩 */
    if (bh.life <= 0){
      const isBig = (bh.r >= bh.baseR * 7);
      const radius = isBig ? Math.max(W, H) : bh.r + 30;

      effects.push({ type:'circle', x:bh.x, y:bh.y, r:0, maxR:radius, life:600, maxLife:600, color:'#000' });

      /* 坍缩伤害 = 500 + 吸弹总伤 ×70%，再吃每秒加成，并吃召唤植物的力量加成 powerMult */
      const pm = (bh.owner && bh.owner.powerMult) || 1;
      const baseDmg = (500 + bh.absorbedDmg * 0.7) * (1 + (bh.ageBonus || 0)) * pm;
      /* 灰烬值 = 吸弹总伤 ×10% + 1800 */
      const ashValue = bh.absorbedDmg * 0.1 + 1800 * (1 + 0.6 * getBuff('poison', 'power'));

      for (let j = 0; j < zombies.length; j++){
        const z = zombies[j];
        if (z.dead || z.isCharmed) continue;
        const d = Math.hypot(z.x - bh.x, z.y - bh.y);
        if (d >= radius) continue;

        /* 1. 坍缩主体伤害 */
        const dealt1 = damageZombie(z, baseDmg, z.x, z.y, '坍缩黑洞');
        bh.totalDealt = (bh.totalDealt || 0) + dealt1;

        /* 2. 灰烬斩杀判定（黑将军除外） */
        if (z.dead) continue;
                if (z.leader){
          const dl = damageZombie(z, ashValue, z.x, z.y, '坍缩黑洞', { ash: true });
          bh.totalDealt = (bh.totalDealt || 0) + dl;
          continue;
        }


                if (z.hp <= ashValue){
          /* 斩杀：本体血量 ≤ 灰烬值，记账 */
          const killDmg = z.hp;
          z.hp = 0;
          damageStats['坍缩黑洞'] = (damageStats['坍缩黑洞'] || 0) + killDmg;
          totalDamage += killDmg;
          statsDirty = true;
          bh.totalDealt = (bh.totalDealt || 0) + killDmg;

          z.ashGrey = true;
          z.ashFreeze = 500;
          effects.push({ type:'text', x:z.x, y:z.y - 20, text:'灰烬斩杀！', life:1200, maxLife:1200, color:'#aaa' });
          killZombie(z);
        } else {
          /* 未斩杀：灰烬作为额外伤害（普通穿甲 / 困难先扣甲） */
          const d2 = damageZombie(z, ashValue, z.x, z.y, '坍缩黑洞', { ash: true });
          bh.totalDealt = (bh.totalDealt || 0) + d2;
        }
      }

      /* 通知曜辰坚果：黑洞已坍缩，重新进入 5 秒冷却；明确不做爆炸回血（已移除 yaoGreed 回盾） */
            if (bh.fromYaochen && bh.owner){
        bh.owner.holeState = 'cooling';
        bh.owner.holeTimer = 5000;
        bh.owner.holeRef = null;
      }


      blackholes.splice(i, 1);
    }
  }
}
/* ==================== 僵尸 AI ==================== */
function updateZombies(dt){
  const a = arena();

  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    if (z.dead) continue;

    /* 训练模式木桩：原地不动、不咬人，每秒回 1 亿血 */
    if (z.isDummy){
      const attempt = z.regenPerSec * dt / 1000;
      if (z.heartMark > 0 && spBuffs.heartFenyin){
        /* 焚心蚀骨·禁疗：本次回血无效，按回血量 ×10% 转真伤反噬 */
        damageZombie(z, attempt * 0.10, z.x, z.y, z.heartOwnerName || '蚀心瘴草', { trueDmg: true });
      } else {
        z.hp = Math.min(z.maxHp, z.hp + attempt);
      }
      continue;
    }

    /* ---- 状态计时 ---- */
    if (z.freezeTimer > 0){
      z.freezeTimer -= dt;
      if (z.freezeTimer <= 0) z.freezeVal = 0;
    }
    if (z.slowTimer > 0){
      z.slowTimer -= dt;
      if (z.slowTimer <= 0){
        z.slowMult = 1;
        if (z.slowNotified){
          z.slowNotified = false;
          effects.push({ type:'text', x:z.x, y:z.y-40, text:'减速消失', life:1000, maxLife:1000, color:'#60a0ff' });
        }
      }
    }
    if (z.fireTimer > 0) z.fireTimer -= dt;
    if (z.frostTimer > 0){
      z.frostTimer -= dt;
      if (z.frostTimer <= 0){ z.frostTimer = 0; z.frostMark = 0; z.frostNotified = false; }
    }
    if (z.emberTimer > 0) z.emberTimer -= dt;

    /* 蒜毒中毒：满 5 层后每秒 20 × 层数，吃场上力量最高的毒系植物的力量加成（普通结算，走减伤/护甲） */
    if (z.poisonStack >= 5 && !z.immunePoison){
      z.poisonTick += dt;
      if (z.poisonTick >= 1000){
        z.poisonTick -= 1000;
        const src = bestPoisonPowerPlant();
        const pw = src ? (src.powerMult || 1) : 1;
        damageZombie(z, 20 * z.poisonStack * pw, z.x, z.y, src ? src.name : '蒜毒');
      }
    }
    if (z.bleeding > 0){
      z.bleeding -= dt;
      z.bleedTick += dt;
if (z.bleedTick >= 500){
        z.bleedTick = 0;
        damageZombie(z, 600 + z.maxHp * 0.02, z.x, z.y, '流血');
      }
    }
    if (z.ashFreeze > 0){
      z.ashFreeze -= dt;
      if (z.ashFreeze <= 0){
        z.ashGrey = false;
      }
    }

    /* ---- 黑将军：每 3 秒移速成长、攻击翻倍；亡魂将旗下全部成长翻倍 ---- */
    if (z.leader){
      if (zombieBuffs.ghostBanner && !z.bannerBoosted){
        z.bannerBoosted = true;
        z.hp *= 2; z.maxHp *= 2; z.biteDmg *= 2; z.speedMult *= 2;
      }
      z.leaderTimer -= dt;
      if (z.leaderTimer <= 0){
        z.leaderTimer = 3000;
        const spdAdd = zombieBuffs.ghostBanner ? 1.0 : 0.5;
        z.speedMult = Math.min(6.0, z.speedMult + spdAdd);
        const biteMul = zombieBuffs.ghostBanner ? 4 : 2;
        z.biteDmg = Math.min(1000000, z.biteDmg * biteMul);
      }
    }

    /* ---- 整装待发：机枪黑橄榄将军大招散射；以朝植物方向为中心 ±20° 扇形；单次只触发一次，须全部释放完毕才能再触发；数量与伤害吃自身攻速倍率（封顶 10 倍） ---- */
    if (z.ironLeader && z.scatterLeft > 0){
      z.scatterTimer -= dt;
      if (z.scatterTimer <= 0){
        z.scatterTimer = 40;
        const burst = Math.min(10, z.scatterLeft);
        for (let k = 0; k < burst; k++){
          const spread = (Math.random() * 2 - 1) * (Math.PI / 9); /* ±20° */
          const ang = (z.scatterAng || 0) + spread;
          const SPD = 0.3;
          enemyBullets.push({
            x: z.x, y: z.y,
            vx: Math.cos(ang) * SPD,
            vy: Math.sin(ang) * SPD,
            damage: z.scatterDmg, dead: false, type: 'ironpea'
          });
        }
        z.scatterLeft -= burst;
      }
    }

    /* ---- 蚀心瘴记：每秒按层数流失最大生命（非真伤，吃减伤） ---- */
    if (z.heartMark > 0){
      z.heartMarkTick += dt;
      if (z.heartMarkTick >= 1000){
        z.heartMarkTick = 0;
        const pct = spBuffs.heartFenyin ? 0.03 : 0.01;
        const dmg = z.maxHp * pct * z.heartMark;
        damageZombie(z, dmg, z.x, z.y, z.heartOwnerName || '蚀心瘴草');
      }
    }

    /* ---- 黑机枪橄榄：每 0.1 秒发射铁豌豆（独立实体子弹，灰银色 #b8bcc4） ---- */
    /* 非魅惑：飞向最近植物（enemyBullets，打植物）；被超级魅惑菇招过来的魅惑 gunner：
       朝最近敌方僵尸射铁豆，进我方 bullets 池打僵尸，与原敌方火力一致（80/0.1s） */
    if (z.gunner){
      z.gunTimer -= dt;
      if (z.gunTimer <= 0){
        if (z.isCharmed){
          /* 魅惑机枪橄榄：找最近的非魅惑敌方僵尸，朝它射铁豆 */
          z.gunTimer = 100;
          let tp = null, nd = Infinity;
          for (let j = 0; j < zombies.length; j++){
            const o = zombies[j];
            if (o.dead || o.isCharmed) continue;
            const d = Math.hypot(o.x - z.x, o.y - z.y);
            if (d < nd){ nd = d; tp = o; }
          }
          if (tp){
            const ang = Math.atan2(tp.y - z.y, tp.x - z.x);
            const IRON_SPD = 0.35;
            bullets.push({
              x: z.x, y: z.y,
              vx: Math.cos(ang) * IRON_SPD,
              vy: Math.sin(ang) * IRON_SPD,
              damage: 80, dead: false, type: 'iron'
            });
          }
        } else {
          /* 副将：每损失 1/10 血量，攻速与铁豆伤害升一档，封顶原 10 倍；整装待发（rally）铁豆基础 ×5 */
          const rallyBase = zombieBuffs.rally ? 5 : 1;
          let interval = 100, ironDmg = 80 * rallyBase;
          if (z.lieutenant){
            const lost = 1 - z.hp / z.maxHp;
            const stage = Math.min(10, Math.floor(lost * 10));
            const mult = Math.min(10, 1 + stage);
            interval = 100 / mult;
            ironDmg = 80 * rallyBase * mult;
          }
          z.gunTimer = interval;
          let tp = null, nd = Infinity;
          for (let pi = 0; pi < plants.length; pi++){
            const p = plants[pi];
            if (p.hp <= 0) continue;
            const d = Math.hypot(p.x - z.x, p.y - z.y);
            if (d < nd){ nd = d; tp = p; }
          }
          if (tp){
            const ang = Math.atan2(tp.y - z.y, tp.x - z.x);
            const IRON_SPD = 0.35;
            enemyBullets.push({
              x: z.x, y: z.y,
              vx: Math.cos(ang) * IRON_SPD,
              vy: Math.sin(ang) * IRON_SPD,
              damage: ironDmg, dead: false, type: 'ironpea'
            });
            /* 删去每发开火的「铁豌豆」刷屏文字，只留子弹本体 */
          }
        }
      }
    }

    /* ---- 黑橄榄副将：防具还在时每 3 秒回复防具总韧性 1/5（只回防具、不回血），防具掉光停止 ---- */
    if (z.oliveElite){
      z.eliteRegenTimer -= dt;
      if (z.eliteRegenTimer <= 0){
        z.eliteRegenTimer = 3000;
        const totalMax = z.layers.reduce(function(s, L){ return s + L.max; }, 0);
        const totalNow = z.layers.reduce(function(s, L){ return s + L.hp; }, 0);
        if (totalNow > 0 && totalNow < totalMax){
          let remain = totalMax / 5;
          for (let k = 0; k < z.layers.length && remain > 0; k++){
            const L = z.layers[k];
            const space = L.max - L.hp;
            const use = Math.min(space, remain);
            L.hp += use;
            remain -= use;
          }
        }
      }
    }

    /* ---- 机枪黑橄榄将军：每 0.5 秒射一颗铁豆（基础 80）；每损失 1/10 血伤害 ×5、攻速 ×2（叠加乘算），
       单发伤害封顶为基础 80 的 50 倍（4000），攻速最高 ×20 封顶 ---- */
    if (z.ironLeader){
      z.gunTimer -= dt;
      if (z.gunTimer <= 0){
        const lost = Math.min(1, 1 - z.hp / z.maxHp);
        const stage = Math.floor(lost * 10);
        /* 伤害乘算 ×5/档，但单发封顶 80×50=4000，不再无上限；整装待发（rally）铁豆基础 ×5 */
        const rallyBase = zombieBuffs.rally ? 5 : 1;
        const dmgMult = Math.min(50, Math.pow(5, stage));
        const spdMult = Math.min(20, Math.pow(2, stage));
        z.gunTimer = 500 / spdMult;
        let tp = null, nd = Infinity;
        for (let pi = 0; pi < plants.length; pi++){
          const p = plants[pi];
          if (p.hp <= 0) continue;
          const d = Math.hypot(p.x - z.x, p.y - z.y);
          if (d < nd){ nd = d; tp = p; }
        }
        if (tp){
          const ang = Math.atan2(tp.y - z.y, tp.x - z.x);
          const IRON_SPD = 0.35;
          enemyBullets.push({
            x: z.x, y: z.y,
            vx: Math.cos(ang) * IRON_SPD,
            vy: Math.sin(ang) * IRON_SPD,
            damage: Math.min(4000, 80 * rallyBase * dmgMult), dead: false, type: 'ironpea'
          });
          /* 删去每发开火的「铁豆」刷屏文字，只留子弹本体 */
          /* 整装待发：每次开火 2% 概率放大招散射；按当前攻速倍率（封顶 10 倍）锁定总颗数与单发伤害，以本次朝向为中心 ±20° */
          if (zombieBuffs.rally && (z.scatterLeft || 0) === 0 && Math.random() < 0.02){
            const lost = Math.min(1, 1 - z.hp / z.maxHp);
            const stage = Math.floor(lost * 10);
            const spdMult = Math.min(10, Math.pow(2, stage));
            z.scatterLeft = Math.round(150 * spdMult);
            z.scatterDmg = Math.round(80 * spdMult);
            z.scatterAng = ang;
            z.scatterTimer = 0;
            effects.push({ type:'text', x:z.x, y:z.y-50, text:'大招散射！', life:1200, maxLife:1200, color:'#ffd040' });
          }
        }
      }
    }

    /* ---- 巨人半血触发 ---- */
    if (z.giant && !z.giantDone && z.hp <= z.maxHp * 0.5){
      z.giantDone = true;
      triggerGiantHalf(z);
    }

    /* ---- 金鸡游艇国王：冲撞碾压；撞防碾压植物被击退 50px 顶回继续撞，撞不防碾压植物直接碾压 ---- */
    if (z.impKing){
      let tp = null, nd = Infinity;
      for (let pi = 0; pi < plants.length; pi++){
        const p = plants[pi];
        if (p.hp <= 0) continue;
        const d = Math.hypot(p.x - z.x, p.y - z.y);
        if (d < nd){ nd = d; tp = p; }
      }
      if (tp){
        const ang = Math.atan2(tp.y - z.y, tp.x - z.x);
        const spd = ZOMBIE_SPEED * z.speedMult;
        z.vx = Math.cos(ang) * spd;
        z.vy = Math.sin(ang) * spd;
        z.x += z.vx * dt;
        z.y += z.vy * dt;
        const contact = Math.hypot(tp.x - z.x, tp.y - z.y) < tp.r + z.r + 2;
        if (contact){
          if (tp.noCrush){
            /* 防碾压植物：不被碾压，国王被顶回 50px 后继续顶撞；冲撞伤害照常结算（每秒 chargeDmg） */
            z.x -= Math.cos(ang) * 50;
            z.y -= Math.sin(ang) * 50;
            applyDamageToPlant(tp, z.chargeDmg * dt / BITE_INTERVAL, false);
            effects.push({ type:'text', x:z.x, y:z.y-40, text:'顶回！', life:800, maxLife:800, color:'#ffd040' });
          } else {
            /* 不防碾压：直接碾压，冲撞伤害 2000 */
            applyDamageToPlant(tp, z.chargeDmg * dt / BITE_INTERVAL, false);
          }
        }
      }
      continue;
    }

    /* ---- 舞王巡演车：移动碾压，接触植物造成 5000 碾压伤害；遇防碾压植物(noCrush)后退 50px 顶回，不硬碾 ---- */
    if (z.stageCar){
      let tp = null, nd = Infinity;
      for (let pi = 0; pi < plants.length; pi++){
        const p = plants[pi];
        if (p.hp <= 0) continue;
        const d = Math.hypot(p.x - z.x, p.y - z.y);
        if (d < nd){ nd = d; tp = p; }
      }
      if (tp){
        const ang = Math.atan2(tp.y - z.y, tp.x - z.x);
        let spd = ZOMBIE_SPEED * z.speedMult;
        if (z.slowTimer > 0) spd *= (z.emberTimer > 0 ? 0.725 : 0.75);
        spd *= (z.slowMult || 1);
        if (impKingBoostStacks > 0) spd *= (1 + 0.2 * impKingBoostStacks);
        z.vx = Math.cos(ang) * spd;
        z.vy = Math.sin(ang) * spd;
        z.x += z.vx * dt;
        z.y += z.vy * dt;
        const contact = Math.hypot(tp.x - z.x, tp.y - z.y) < tp.r + z.r + 2;
        if (contact){
          if (tp.noCrush){
            /* 防碾压植物：不被碾压，巡演车被顶回 50px 后继续顶，不造成伤害 */
            z.x -= Math.cos(ang) * 50;
            z.y -= Math.sin(ang) * 50;
            effects.push({ type:'text', x:z.x, y:z.y-40, text:'顶回！', life:800, maxLife:800, color:'#ffd76a' });
          } else {
            /* 不防碾压：碾压伤害 5000 */
            applyDamageToPlant(tp, z.crushDmg * dt / BITE_INTERVAL, false);
          }
        }
      }
      continue;
    }

    /* ---- 究极小鬼国王：只向屏幕下方外逃，不攻击不魅惑；免疫击退不会被击退，
       逃出场外后在僵尸生成点重新生成一只满血金鸡游艇国王 ---- */
    if (z.impKingEscape){
      z.vx = 0;
      z.vy = ZOMBIE_SPEED;   /* 逃跑速度＝普通僵尸（高坚果僵尸）1 倍移速，原来的 2 倍已取消 */
      z.x += z.vx * dt;
      z.y += z.vy * dt;
      const out = z.x - z.r < a.x || z.x + z.r > a.x + a.w || z.y - z.r > a.y + a.h;
      if (out){
        z.dead = true;
        const nk = makeZombieObj('imp_king', a.x + a.w - 110, a.y + a.h - 40 - ZOMBIE_R * 1.5);
        impKingBoostStacks++; /* 出逃重生归来也算一次登场，永久再叠 +20% */
        zombies.push(nk);
        effects.push({ type:'text', x:a.x+a.w-110, y:a.y+a.h-80, text:'金鸡游艇国王归来！', life:1500, maxLife:1500, color:'#ffd040' });
      }
      continue;
    }

    /* ---- 自爆小丑 ---- */
    if (z.key === 'clown'){
      let nearPlant = false;
      for (let pi = 0; pi < plants.length; pi++){
        const p = plants[pi];
        if (p.hp <= 0) continue;
        if (Math.hypot(p.x - z.x, p.y - z.y) < p.r + z.r + 5){ nearPlant = true; break; }
      }
      if (nearPlant){
        z.clownTimer += dt;
        if (z.clownTimer >= 3000){
z.dead = true;
          effects.push({ type:'circle', x:z.x, y:z.y, r:0, maxR:150, life:500, maxLife:500, color:'#ff2020' });
          for (let pi = 0; pi < plants.length; pi++){
            const p = plants[pi];
            if (p.hp <= 0) continue;
            if (Math.hypot(p.x - z.x, p.y - z.y) < 150){
              /* 自爆小丑：造成目标最大血量 50%（不再固定 100 万） */
              applyDamageToPlant(p, p.maxHp * 0.5, true);
            }
          }
          continue;
        }
      } else {
        z.clownTimer = 0;
      }
    }

    /* ---- 冻结：不移动、不啃咬 ---- */
    if (z.freezeTimer > 0){ z.biting = false; continue; }

    /* ---- 找目标 ---- */
    let target = null;
    let nd = Infinity;

    /* 优先找敌对僵尸（魅惑僵尸 vs 普通僵尸） */
    for (let j = 0; j < zombies.length; j++){
      const o = zombies[j];
      if (o === z || o.dead) continue;
      if (o.isCharmed === z.isCharmed) continue;
      if (!z.isCharmed){
        /* 普通僵尸面前有植物时优先啃植物，不互殴 */
        let blocked = false;
        for (let pi = 0; pi < plants.length; pi++){
          const p = plants[pi];
if (p.hp <= 0 || p.noBlock) continue;
          if (Math.hypot(p.x - z.x, p.y - z.y) < p.r + z.r + 5){ blocked = true; break; }
        }
        if (blocked) continue;
      }
      const d = Math.hypot(o.x - z.x, o.y - z.y);
      if (d < nd){ nd = d; target = o; }
    }

    /* 没有敌对僵尸，找植物 */
    if (!target){
      for (let pi = 0; pi < plants.length; pi++){
        const p = plants[pi];
        if (p.hp <= 0) continue;
        const d = Math.hypot(p.x - z.x, p.y - z.y);
        if (d < nd){ nd = d; target = p; }
      }
    }

    /* ---- 啃咬 ---- */
    z.biting = false;
    if (target && nd < target.r + z.r + 2){
      z.biting = true;
      let dmg = z.biteDmg * dt / BITE_INTERVAL;
      if (z.slowTimer > 0) dmg *= 0.75;
      /* 魅惑系（普通/特种/武装）伤害吃我方魅惑机枪、超级魅惑机枪获得的力量 */
      if (z.isCharmed){
        const charmPow = getBuff('charm', 'power') + getBuff('charm_super', 'power');
        dmg *= (1 + 0.6 * charmPow);
      }

      if (target.name){
        /* 是植物 */
        /* 黑橄榄副将：被它啃到的植物 3 秒内无法回血 */
        if (z.oliveElite) target.healBlockTimer = 3000;
        let finalDmg = dmg;
        if (target.isDefense && target.limitDmg > 0){
          finalDmg = Math.min(dmg, target.limitDmg * dt / BITE_INTERVAL + dmg * 0.15);
        }
        /* 黑将军：非防御植物一口秒杀并转化；机枪黑橄榄将军走普通分支，防御植物照吃 limitDmg 限伤 */
        if (z.key === 'black_general' && !target.isDefense && !target.noCrush && target.limitDmg === 0){
convertPlantToZombie(target);
        } else if (z.key === 'black_general' && target.isDefense){
          const leaderBite = Math.min(1000000, z.biteDmg) * dt / BITE_INTERVAL;
          applyDamageToPlant(target, leaderBite, false, z.giant ? { smash: true } : null);
          /* 荆棘护甲：反弹本次啃咬 50% 真实伤害 */
          if (boughtOnce.thorn) damageZombie(z, leaderBite * 0.5, z.x, z.y, '荆棘护甲', { trueDmg: true });
        } else {
          applyDamageToPlant(target, finalDmg, false, z.giant ? { smash: true } : null);
          /* 荆棘护甲：反弹本次啃咬 50% 真实伤害 */
          if (boughtOnce.thorn && finalDmg > 0) damageZombie(z, finalDmg * 0.5, z.x, z.y, '荆棘护甲', { trueDmg: true });
        }
      } else {
        /* 是僵尸（互殴） */
        if (z.key === 'black_general'){
          if (!target.limitDmg) damageZombie(target, z.biteDmg * dt / BITE_INTERVAL * 3, target.x, target.y, '黑将军');
          else damageZombie(target, z.biteDmg * dt / BITE_INTERVAL, target.x, target.y, '黑将军');
        } else {
          damageZombie(target, dmg, target.x, target.y, z.isCharmed ? '魅惑僵尸' : z.name);
        }
      }
    }

    /* ---- 移动 ---- */
    if (!z.biting){
      z.x += z.vx * dt;
      z.y += z.vy * dt;
      bounce(z, z.r);

      if (target){
        const ang = Math.atan2(target.y - z.y, target.x - z.x);
        let spd = ZOMBIE_SPEED * z.speedMult;
        if (z.slowTimer > 0) spd *= (z.emberTimer > 0 ? 0.725 : 0.75);
        spd *= (z.slowMult || 1);
        /* 金鸡游艇国王永久加速：每登场一次本场基础移速 +20%（加法叠加、无上限、不随死亡消失） */
        if (impKingBoostStacks > 0) spd *= (1 + 0.2 * impKingBoostStacks);
        z.vx = Math.cos(ang) * spd;
        z.vy = Math.sin(ang) * spd;
}
    }
  }
}

/* 普通魅惑僵尸攒满 50 只 → 融合为 1 只特种魅惑僵尸：
   血量 = 50 只总血量 ×100，攻击力 = 单只 ×100，半径 20，打死即死、不重生 */
function checkCharmMerge(){
  let changed = true;
  while (changed){
    changed = false;

    /* 第二层：10 只特种魅惑僵尸 → 特种武装魅惑僵尸
       血量 = 10 只 maxHp 总和 ×500；伤害 = 单只特种 ×500 */
    const specials = zombies.filter(function(z){ return !z.dead && z.isSpecialCharm && !z.isArmedCharm; });
    /* 不封顶：凑满 10 只特种即融武装，不检查场上已有几只 */
    if (specials.length >= 10){
      const group = specials.slice(0, 10);
      let sumMaxHp = 0;
      const singleBite = group[0].biteDmg;
      let sx = 0, sy = 0;
      group.forEach(function(z){ sumMaxHp += z.maxHp; sx += z.x; sy += z.y; });
      const cx = sx / 10, cy = sy / 10;
      const armedHp = Math.round(sumMaxHp * 500);
      const armed = {
        key:'armed_charmed', name:'特种武装魅惑僵尸',
        color:'#5a1f7a', glow:'#ffd060',
        r:30, x:cx, y:cy,
        hp:armedHp, maxHp:armedHp,
        layers:[], dead:false, biting:false,
        biteDmg: Math.round(singleBite * 500),
        isCharmed:true, isSpecialCharm:true, isArmedCharm:true,
        speedMult:1, vx:0, vy:0, slowMult:1,
        dmgReduction:0, leaderArmor:0,
        freezeVal:0, freezeTimer:0, freezeCount:0, slowTimer:0, slowNotified:false,
        fireTimer:0, blazeTimer:0, blazeNotified:false, chained:false,
        bleeding:0, bleedTick:0, poisonStack:0, poisonTick:0,
        poisonHit:0, burnStack:0,
        ashFreeze:0, ashGrey:false,
        heartDu:0, heartMark:0, heartSeal:0, heartMarkTick:0, heartOwnerName:'',
        clownTimer:0, giant:null, giantDone:false, leader:false, obsidianLeader:false,
        gunner:false, gunTimer:100, leaderTimer:3000, spawnX:cx
      };
      const mergedSet = new Set(group);
      zombies = zombies.filter(function(z){ return !mergedSet.has(z); });
      zombies.push(armed);
      effects.push({ type:'circle', x:cx, y:cy, r:0, maxR:110, life:400, maxLife:400, color:'#ffd060' });
      effects.push({ type:'text', x:cx, y:cy-30, text:'融合！特种武装魅惑僵尸', life:1500, maxLife:1500, color:'#ffd060' });
      changed = true;
      continue;
    }

    /* 第一层：50 只普通魅惑僵尸 → 特种魅惑僵尸
       血量 = 50 只 maxHp 总和 ×100；伤害 = 单只 ×100 */
    const normal = zombies.filter(function(z){ return !z.dead && z.isCharmed && !z.isSpecialCharm && !z.noMerge; });
    /* 不封顶：凑满 50 只普通即融特种，不检查场上已有几只 */
    if (normal.length >= 50){
      const group = normal.slice(0, 50);
      let sumMaxHp = 0;
      const singleBite = group[0].biteDmg;
      let sx = 0, sy = 0;
      group.forEach(function(z){ sumMaxHp += z.maxHp; sx += z.x; sy += z.y; });
      const cx = sx / 50, cy = sy / 50;
      const specialHp = Math.round(sumMaxHp * 100);
      const special = {
        key:'special_charmed', name:'特种魅惑僵尸',
        color:'#8a1f5e', glow:'#ff5cc0',
        r:20, x:cx, y:cy,
        hp:specialHp, maxHp:specialHp,
        layers:[], dead:false, biting:false,
        biteDmg: Math.round(singleBite * 100),
        isCharmed:true, isSpecialCharm:true,
        speedMult:1, vx:0, vy:0, slowMult:1,
        dmgReduction:0, leaderArmor:0,
        freezeVal:0, freezeTimer:0, freezeCount:0, slowTimer:0, slowNotified:false,
        fireTimer:0, blazeTimer:0, blazeNotified:false, chained:false,
        bleeding:0, bleedTick:0, poisonStack:0, poisonTick:0,
        poisonHit:0, burnStack:0,
        ashFreeze:0, ashGrey:false,
        heartDu:0, heartMark:0, heartSeal:0, heartMarkTick:0, heartOwnerName:'',
        clownTimer:0, giant:null, giantDone:false, leader:false, obsidianLeader:false,
        gunner:false, gunTimer:100, leaderTimer:3000, spawnX:cx
      };
      const mergedSet = new Set(group);
      zombies = zombies.filter(function(z){ return !mergedSet.has(z); });
      zombies.push(special);
      effects.push({ type:'circle', x:cx, y:cy, r:0, maxR:80, life:400, maxLife:400, color:'#ff5cc0' });
      effects.push({ type:'text', x:cx, y:cy-30, text:'融合！特种魅惑僵尸', life:1500, maxLife:1500, color:'#ff5cc0' });
      changed = true;
    }
  }
}

/* 巨人半血触发 */
function triggerGiantHalf(z){
  const kind = z.giant;
  effects.push({ type:'text', x:z.x, y:z.y-50, text:'觉醒！', life:1500, maxLife:1500, color:'#ffdd44' });

  if (kind === 'white'){
    /* 扔 1 只小鬼僵尸（朝植物方投出） */
    const g = makeZombieObj('imp', z.x - 60, z.y + (Math.random()-0.5)*80);
    zombies.push(g);
    effects.push({ type:'text', x:z.x, y:z.y-70, text:'扔出小鬼！', life:1200, maxLife:1200, color:'#fff' });
  } else if (kind === 'blue'){
    /* 极速 */
    z.speedMult *= 1.8;
    effects.push({ type:'text', x:z.x, y:z.y-70, text:'极速！', life:1200, maxLife:1200, color:'#60a0ff' });
  } else if (kind === 'yellow'){
    /* 扔 5 只小鬼僵尸（朝植物方投出） */
    for (let i = 0; i < 5; i++){
      const g = makeZombieObj('imp', z.x - 60 - Math.random()*60, z.y + (Math.random()-0.5)*160);
      zombies.push(g);
    }
    effects.push({ type:'text', x:z.x, y:z.y-70, text:'5 鬼齐发！', life:1200, maxLife:1200, color:'#ffff60' });
  } else if (kind === 'green'){
    /* 召唤 3 只普通僵尸 */
for (let i = 0; i < 3; i++){
      const g = makeZombieObj('iron_nut', z.x - 60 - Math.random()*60, z.y + (Math.random()-0.5)*160);
      zombies.push(g);
    }
    effects.push({ type:'text', x:z.x, y:z.y-70, text:'召唤援军！', life:1200, maxLife:1200, color:'#60ff60' });
  } else if (kind === 'red'){
    /* 免红温减伤 10%：已在 applyAuras 中生效，这里给个提示 */
    effects.push({ type:'text', x:z.x, y:z.y-70, text:'免疫红温！', life:1200, maxLife:1200, color:'#ff6060' });
  }
}

/* ==================== 植物受伤 ==================== */
function applyDamageToPlant(p, dmg, isTrue, src){
  if (p.hp <= 0) return;
  if (p.godShield > 0) return;   /* 战术充能：装备提供的开局 1.5 秒无敌金身，保留 */
  if (p.ult) return;             /* 大招期间完全无敌，持续时长=大招剩余；黑将军转化不走本函数，仍可被转化 */

  /* 玄钢地刺：只被砸击型（巨人这类）打到，普通啃咬/子弹打不到 */
  if (p.isSpike && !(src && src.smash)) return;

  /* 黑曜石堡垒坚果：先把上次记录的原始伤害反弹出去，再记录本次新值（原始值=过限伤/减伤之前） */
  if (p.obsidianFort){
    if (p.recorded > 0){
      const alive = zombies.filter(function(z){ return !z.dead && !z.isCharmed; });
      if (spBuffs.obsidianLink){
        /* 连锁玄营：每个僵尸都吃完整记录值，先叠红温等全局加伤，最后×2；非真实伤害、过敌方减伤 */
        const full = p.recorded * 2;
        for (let i = 0; i < alive.length; i++){
          damageZombie(alive[i], full, alive[i].x, alive[i].y, p.name);
        }
      } else {
        /* 无词条：记录值÷场上僵尸总数平分给全屏所有僵尸，吃红温全局加伤，非真实伤害、过敌方减伤 */
        const per = alive.length ? p.recorded / alive.length : 0;
        for (let i = 0; i < alive.length; i++){
          damageZombie(alive[i], per, alive[i].x, alive[i].y, p.name);
        }
      }
      p.recorded = 0;
    }
    p.recorded = dmg;
  }

  /* 冰萃火炼：黑曜石坚果、玄钢坚果、玄钢地刺、黑曜石堡垒坚果受到的伤害全部÷2 */
  if (spBuffs.iceQuench && (p.key === 'obsidian' || p.key === 'steel_nut' || p.isSpike || p.obsidianFort)){
    dmg *= 0.5;
  }

  if (!isTrue && p.limitDmg > 0){
    /* 限伤：每次最多吃 limitDmg（按帧折算更合理，这里直接按瞬时上限处理） */
    if (dmg > p.limitDmg){
      dmg = p.limitDmg;
    }
    /* 曜辰冷却期 33% 减伤 */
    if (p.isYaochen && p.reviveCd > 0) dmg *= 0.67;
  }

    /* 金蛋·无尽贪婪：开洞期间减伤 33% */
  if (p.isYaochen && spBuffs.yaoGreed && p.holeState === 'active'){
    dmg *= 0.67;
  }

  /* 曜辰/玄钢坚果：先吃盾 */
  if (p.shield > 0){
    const eff = (p.isYaochen && spBuffs.yaoRuin) ? 1.25 : 1;
    const use = Math.min(p.shield, dmg / eff);
    p.shield -= use;
    dmg -= use * eff;
  }

  p.hp -= dmg;

  if (p.hp < 0) p.hp = 0;

  /* 超级冷寂寒冰菇死亡：全场冻结 3 秒 + 36000 灰烬（吃力量与极寒之力加伤） */
  if (p.isAvalanche && p.hp <= 0 && !p.deathBurst){
    p.deathBurst = true;
    const pm = p.powerMult || 1;
    const ash = 36000 * pm * avalancheBonus();
    effects.push({ type:'text', x:p.x, y:p.y-40, text:'冷寂·终焉！', life:1500, maxLife:1500, color:'#a0e0ff' });
    for (let i = 0; i < zombies.length; i++){
      const z = zombies[i];
      if (z.dead || z.isCharmed) continue;
      damageZombie(z, ash, z.x, z.y, p.name, { ash:true });
      if (!z.dead) applyFreeze(z, 3000, pm);
    }
  }

  /* 霜印冰蕊死亡：全场敌人 +2 层霜印 */
  if (p.isFrostMark && p.hp <= 0 && !p.frostDeath){
    p.frostDeath = true;
    effects.push({ type:'text', x:p.x, y:p.y-40, text:'霜印扩散！', life:1200, maxLife:1200, color:'#90d0ff' });
    for (let i = 0; i < zombies.length; i++){
      const z = zombies[i];
      if (z.dead || z.isCharmed) continue;
      frostMarkAdd(z, 2);
    }
  }

  /* 超级冷寂毁灭菇死亡：亡语全屏灰烬 = 50 万 + 全场僵尸最大血量总和 ×50%（记录保留） */
  if (p.isSuperDoom && p.hp <= 0 && !p.doomDeath){
    p.doomDeath = true;
    superDoomDeath(p);
  }

/* 玄钢坚果反伤 10%（吃力量） */
  if (p.isThorn && dmg > 0){
    for (let i = 0; i < zombies.length; i++){
      const z = zombies[i];
      if (z.dead || z.isCharmed) continue;
      if (Math.hypot(z.x - p.x, z.y - p.y) < p.r + z.r + 6){
        damageZombie(z, dmg * 0.1 * p.powerMult, z.x, z.y, p.name);
      }
    }
  }
}

/* 黑将军：把植物转化为满血黑橄榄高坚果 */
function convertPlantToZombie(p){
  const idx = plants.indexOf(p);
  if (idx < 0) return;
  p.hp = 0;
  effects.push({ type:'text', x:p.x, y:p.y-40, text:'转化！', life:1200, maxLife:1200, color:'#f00' });
  const nz = makeZombieObj('black_iron_nut', p.x, p.y);
  nz.speedMult = 1.5;
  zombies.push(nz);
}

/* ==================== 主循环 ==================== */
function loopFrame(now){
  const rawDt = now - lastTime;
  lastTime = now;

  /* 暂停中（图鉴全屏打开）或已结束：只重绘，不推进逻辑 */
  if (gameOver || paused){
    /* 结算兜底：只要已进入结束状态，结算框就不允许被漏掉 */
    if (gameOver){
      const r = document.getElementById('result');
      if (r && r.style.display === 'none') r.style.display = 'block';
    }
    render();
    return;
  }

  const dt = Math.min(rawDt, 50);
  updateDoomPending(dt);
  const a = arena();

  if (trainingMode) trainStats.elapsed += dt;

  hasGod       = spBuffs.brotherGlory;
  hasForce     = spBuffs.bruteForce;
  hasZero      = spBuffs.absoluteZero;
  hasSunCreate = spBuffs.humanSun;
  hasGold      = spBuffs.goldShine;

  if (buffs['ice_super']) buffs['ice_super'].freezeLv = spBuffs.coldSnap;
  if (buffs['destroyer_super']) buffs['destroyer_super'].boom = spBuffs.boomRoar;
  ['super','ice_super','cherry_super','destroyer_super','poison_super','blaze_super','charm_super','fire_super'].forEach(function(k){
    if (buffs[k]) buffs[k].ult = spBuffs.gunEssence;
  });

  /* ---------- 太阳神 / 月亮神 全局效果 ---------- */
  let sunGods = 0, moonGods = 0;
  for (let i = 0; i < plants.length; i++){
    const p = plants[i];
    if (p.hp <= 0) continue;
    if (p.isSunGod)  sunGods++;
    if (p.isMoonGod) moonGods++;
  }
  /* 全场最多各 1 个召唤物 */
  const sunCount  = (sunOrbLife  > 0) ? 1 : 0;
  const moonCount = (moonOrbLife > 0) ? 1 : 0;


    /* 召唤物全场倒计时：各最多 1 个 */
  if (sunOrbLife > 0){ sunOrbLife -= dt; if (sunOrbLife < 0) sunOrbLife = 0; }
  if (moonOrbLife > 0){ moonOrbLife -= dt; if (moonOrbLife < 0) moonOrbLife = 0; }

  /* 太阳在场：每秒 +150 阳光；仅当阳光超过 15000 才扣 250/秒并伤害翻倍 */
  if (sunCount > 0){
    sun += 150 * sunCount * dt / 1000;
  }
  if (sunCount > 0 && sun > SUN_CAP){
    sun = Math.max(SUN_CAP, sun - 250 * sunCount * dt / 1000);
  }

  /* 机制 A/B：阳光 > 15000 时太阳伤害翻倍 */
  if (sunCount > 0){
    timerSun = (timerSun || 0) + dt;
    if (timerSun >= 500){
      timerSun = 0;
      let baseSunDmg = 100 + 400 * sunGods;
      if (sun > SUN_CAP){
        baseSunDmg *= 2;
        sun = Math.max(SUN_CAP, sun - 250);
      }
      if (hasGold) baseSunDmg *= 2;
      if (hasSunCreate) baseSunDmg *= 4;

      for (let i = 0; i < zombies.length; i++){
        const z = zombies[i];
        if (z.dead || z.isCharmed) continue;
        damageZombie(z, baseSunDmg, z.x, z.y, '太阳神', { trueDmg: true });
        sun += 200; /* 太阳每次命中僵尸 +200 阳光 */
      }
    }
  } else {
    timerSun = 0;
  }

  /* 月亮神：每秒全场回血 */
  if (moonCount > 0){
    timerMoon = (timerMoon || 0) + dt;
if (timerMoon >= 1000){
      timerMoon = 0;
      /* 新公式：基础 4000，吃 50% 植物力量；现有倍率（金光 ×2、人造太阳 ×3、有太阳 ×2）照旧；
         半血 ×3 仍保留；最后再加“全场植物最大血量总和 ×1%” */
      let moonPower = 1;
      for (let i = 0; i < plants.length; i++){
        const mp = plants[i];
        if (mp.hp > 0 && mp.isMoonGod){ moonPower = mp.powerMult || 1; break; }
      }
      let healBase = (4000 + 4000 * 0.5 * (moonPower - 1)) * moonCount;
      if (hasGold) healBase *= 2;
      if (hasSunCreate) healBase *= 3;
      if (sunCount > 0) healBase *= 2;

      let plantHpSum = 0;
      for (let i = 0; i < plants.length; i++){
        if (plants[i].hp > 0) plantHpSum += plants[i].maxHp;
      }
      const hpBonus = plantHpSum * 0.01;

      for (let i = 0; i < plants.length; i++){
        const p = plants[i];
        if (p.hp <= 0) continue;
        /* 黑将军在场只对植物方禁疗；黑橄榄副将啃咬挂的 3 秒禁疗同样阻断 */
        const generalHere = zombies.some(function(z){ return z.key === 'black_general' && !z.dead; });
        if (generalHere || p.healBlockTimer > 0) continue;
        let h = healBase;
        if (p.hp < p.maxHp * 0.5) h *= 3;
        h += hpBonus;
        p.hp = Math.min(p.maxHp, p.hp + h);
      }
    }
  } else {
    timerMoon = 0;
  }

  /* ---------- 更新顺序 ---------- */
  updateZombies(dt);
  applyAuras();
  checkCharmMerge();
  updatePlants(dt);
  updateBlackholes(dt);
  updatePoisons(dt);
  updateSpirals(dt);

  /* ---------- 子弹飞行与碰撞 ---------- */
  for (let i = 0; i < bullets.length; i++){
    const b = bullets[i];
    if (b.dead) continue;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < a.x || b.x > a.x + a.w || b.y < a.y || b.y > a.y + a.h){
      b.dead = true;
      continue;
    }
    const hitR = b.big ? 18 : BULLET_R;
    for (let j = 0; j < zombies.length; j++){
      const z = zombies[j];
      if (z.dead || z.isCharmed) continue;
      if (b.pierced && b.pierced.indexOf(z) >= 0) continue;   /* 这颗子弹已经穿过它了 */
      if (Math.hypot(b.x - z.x, b.y - z.y) < z.r + hitR){
        /* 红温穿透：blaze 子弹撞上已经红温的僵尸，且还有穿透次数 */
        if (b.type === 'blaze' && b.pierceLeft > 0 && (spBuffs.blazePierce || z.blazeTimer > 0)){
          if (spBuffs.blazePierce){
            /* 百步穿杨：赤焰弹无限穿透，撞到谁就打谁，子弹不消失 */
            onBulletHit(b, z);
            b.pierced.push(z);
            continue;
          }
          if (!b.pierceDone){        /* 一颗子弹穿透全程只出这一次伤害 */
            onBulletHit(b, z);
            b.pierceDone = true;
          }
          b.pierced.push(z);
          b.pierceLeft--;            /* 用掉一次穿透，子弹不消失，继续往前飞 */
          continue;
        }
        /* 卷涡弩炮：单发最多穿透 3 个僵尸，每次命中都结算伤害并继续飞，打满 3 次销毁 */
        if (b.type === 'vortex' && b.pierceLeft > 0){
          onBulletHit(b, z);
          b.pierced.push(z);
          b.pierceLeft--;
          if (b.pierceLeft <= 0) b.dead = true;
          continue;
        }
        /* 普通命中：打伤害、子弹消失 */
        onBulletHit(b, z);
        b.dead = true;
        break;
      }
    }
  }
  bullets = bullets.filter(function(b){ return !b.dead; });

  /* ---------- 敌方铁豌豆飞行与命中植物 ---------- */
  for (let i = 0; i < enemyBullets.length; i++){
    const eb = enemyBullets[i];
    if (eb.dead) continue;
    eb.x += eb.vx * dt;
    eb.y += eb.vy * dt;
    if (eb.x < a.x || eb.x > a.x + a.w || eb.y < a.y || eb.y > a.y + a.h){
      eb.dead = true;
      continue;
    }
    for (let j = 0; j < plants.length; j++){
      const p = plants[j];
      if (p.hp <= 0) continue;
      if (Math.hypot(eb.x - p.x, eb.y - p.y) < p.r + BULLET_R){
        applyDamageToPlant(p, eb.damage, false);
        eb.dead = true;
        break;
      }
    }
  }
  enemyBullets = enemyBullets.filter(function(eb){ return !eb.dead; });

  /* ---------- 特效更新 ---------- */
  for (let i = 0; i < effects.length; i++){
    const e = effects[i];
    e.life -= dt;
    if (e.type === 'circle') e.r = e.maxR * (1 - e.life / e.maxLife);
    if (e.type === 'floatText') e.y += e.vy * dt;
  }
  effects = effects.filter(function(e){
    if (e.type === 'floatText' && e.life <= 0) floatTextCount = Math.max(0, floatTextCount - 1);
    return e.life > 0;
  });

  /* ---------- 清理 ---------- */
  for (let i = 0; i < plants.length; i++){
    if (plants[i].hp <= 0) plants[i].hp = 0;
  }
  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    if (z.hp <= 0 && !z.dead) killZombie(z);
    if (z.ashFreeze <= 0) z.ashGrey = false;
  }

  /* ---------- 胜负判定（训练模式不判胜负） ---------- */
  if (!trainingMode && !doomPending){
    const allPlantsDead = plants.every(function(p){ return p.hp <= 0; });
    const aliveZombies = zombies.filter(function(z){ return !z.isCharmed; });
    const allZombiesDead = aliveZombies.every(function(z){ return z.dead; });
    /* 全灭优先判胜：亡语/同归于尽把最后一只僵尸也带走时，不能因为最后植物倒下就判负 */
    if (allZombiesDead && aliveZombies.length > 0){
      endGame(true);
    } else if (allPlantsDead){
      endGame(false);
    } else if (allZombiesDead && chosenEmptySafe()){
      endGame(true);
    }
  }

  /* 清掉已经死亡的僵尸，避免尸体一直堆在内存里、越玩越卡；
     蓄力期间先保留尸体，否则全灭后数组被清空，下一帧会把“植物获胜”误判成失败 */
  if (!gameOver && !doomPending) zombies = zombies.filter(function(z){ return !z.dead; });

  render();
}

/* 主循环安全壳：单帧异常不会再让整局停住；错误照常打进控制台，下一帧继续 */
function loop(now){
  try {
    loopFrame(now);
  } catch(err){
    console.error('主循环异常', err);
  }
  rafId = requestAnimationFrame(loop);
}

function chosenEmptySafe(){
  return zombies.filter(function(z){ return !z.isCharmed && !z.dead; }).length === 0;
}

/* ==================== 结算 ==================== */
/* 积分暴涨：前 5 轮、不论是不是商店回合，10% 概率在上方多出一个可买词条 */
function maybeOfferScoreBoost(container){
  const old = document.getElementById('boostOffer');
  if (old) old.remove();
  if (scoreBoost > 0 || round > 5) return;
  if (Math.random() >= 0.1) return;

  const offer = document.createElement('div');
  offer.id = 'boostOffer';
  offer.style.cssText = 'margin:0 0 14px 0;padding:12px;background:#2a1a00;border:2px solid #f5c542;border-radius:8px;color:#ffd76a;text-align:center;';

  const title = document.createElement('div');
  title.innerHTML = '<b>积分暴涨（限时词条）</b>';
  offer.appendChild(title);

  const desc = document.createElement('div');
  desc.style.cssText = 'font-size:13px;margin-top:6px;line-height:1.5';
  desc.textContent = '积分获取效率 +500%；第 10 轮以后每轮 -10%，最低保底每轮 100 积分。';
  offer.appendChild(desc);

  const btn = document.createElement('button');
  btn.textContent = '2000 积分购买';
  btn.style.cssText = 'margin-top:10px;padding:6px 18px;background:#f5c542;border:none;border-radius:6px;cursor:pointer;font-weight:bold;';
  btn.onclick = function(){
    if (score < 2000){ notify('积分不足！'); return; }
    score -= 2000;
    scoreBoost = 5;
    offer.remove();
    renderShop();
  };
  offer.appendChild(btn);

  container.insertBefore(offer, container.firstChild);
}

function endGame(won){
  if (gameOver) return;
  gameOver = true;
  /* 先把结算框显示出来：即使后面建面板/商店时出错，也不会出现“空场、无结算、无法继续” */
  document.getElementById('result').style.display = 'block';

  document.getElementById('resultText').innerHTML = won
    ? '植物获胜！<span style="display:block;font-size:22px;color:#bbb;margin-top:8px">你赢了</span>'
    : '僵尸获胜！<span style="display:block;font-size:22px;color:#bbb;margin-top:8px">你输了</span>';

  const buffLayout = document.getElementById('buffLayout');
  const buffContainer = document.getElementById('buffContainer');
  const nextBtn = document.getElementById('nextRoundBtn');
  const shopContainer = document.getElementById('shopContainer');
  const btn = document.getElementById('resultBtn');

  buffLayout.innerHTML = '';
  nextBtn.className = 'nextBtn disabled';
  pendingBuffs = [];
  try {
if (won){
    btn.style.display = 'none';
    buffContainer.style.display = 'block';

    /* 商店：第 9 轮首开，第 10 轮不出（避免连着买两次），之后每 10 轮（20、30、40…）开放；每次商店回合重新陈列一批 */
    if (round === 9 || (round % 10 === 0 && round >= 20)){
      shopRoll = null;
      shopContainer.style.display = 'block';
      renderShop();
    } else {
      shopContainer.style.display = 'none';
    }

    buildBuffPanel(buffLayout, updateNextBtn);
    maybeOfferScoreBoost(buffContainer);

    function updateNextBtn(){
      if (pendingBuffs.length > 0) nextBtn.className = 'nextBtn enabled';
      else nextBtn.className = 'nextBtn disabled';
    }
    nextBtn.onclick = tryNextRound;
  } else {
    buffContainer.style.display = 'none';
    shopContainer.style.display = 'none';
    btn.style.display = 'inline-block';
  }
  } catch(err){
    console.error('结算面板异常', err);
    shopContainer.style.display = 'none';
    if (won){
      /* 赢了但面板构建失败：不吞掉这一局，直接开放“进入下一回合” */
      buffContainer.style.display = 'block';
      nextBtn.className = 'nextBtn enabled';
      nextBtn.onclick = tryNextRound;
      btn.style.display = 'none';
    } else {
      buffContainer.style.display = 'none';
      btn.style.display = 'inline-block';
    }
  }
}
/* ==================== 强化面板 ==================== */
let buffBtnMap = {};
function buildBuffPanel(buffLayout, updateNextBtn){
  buffBtnMap = {};
  selectedRoles.forEach(function(rk){
    const t = PLANT_TEMPLATES[rk];
    const col = document.createElement('div');
    col.className = 'buff-col';

    const h = document.createElement('h3');
    h.textContent = t.name;
    col.appendChild(h);

    let opts = ['speed', 'power', 'hp'];
    if (t.isDefense || t.spike) opts = ['hp'];

    const names = {
      speed: '速度 +30%',
      power: (rk === 'cherry_super') ? '力量 +80%' : '力量 +60%',
      hp: '生命 +40%'
    };

    const entry = { buttons: {}, opt: null };
    let selectedBtn = null;

    opts.forEach(function(opt){
      const b = document.createElement('button');
      b.textContent = names[opt];
      entry.buttons[opt] = b;
      b.onclick = function(){
        pendingBuffs = pendingBuffs.filter(function(p){ return p.target !== rk; });
        if (selectedBtn === b){
          b.style.background = '#3a7bd5';
          b.style.color = '#fff';
          selectedBtn = null;
          entry.opt = null;
        } else {
          if (selectedBtn){
            selectedBtn.style.background = '#3a7bd5';
            selectedBtn.style.color = '#fff';
          }
          selectedBtn = b;
          b.style.background = '#f5c542';
          b.style.color = '#222';
          entry.opt = opt;
          pendingBuffs.push({ type: opt, target: rk });
        }
        updateNextBtn();
      };
      col.appendChild(b);
    });

    buffBtnMap[rk] = entry;
    buffLayout.appendChild(col);
  });
}

/* 保存 / 套用最佳选择（localStorage，try/catch 兜底） */
function saveBestBuffs(){
  const data = pendingBuffs.map(function(b){ return { type:b.type, target:b.target }; });
  try {
    localStorage.setItem('pvz_best_buffs', JSON.stringify(data));
    notify('已保存当前最佳选择。');
  } catch (e){
    notify('当前环境无法本地保存，选择未保存。');
  }
}
function applyBestBuffs(){
  let data = null;
  try { data = JSON.parse(localStorage.getItem('pvz_best_buffs') || 'null'); } catch (e){ data = null; }
  if (!data || !data.length){ notify('还没有保存过最佳选择。'); return; }
  pendingBuffs = [];
  Object.keys(buffBtnMap).forEach(function(rk){
    const e = buffBtnMap[rk];
    Object.keys(e.buttons).forEach(function(opt){
      const b = e.buttons[opt];
      b.style.background = '#3a7bd5';
      b.style.color = '#fff';
    });
  });
  data.forEach(function(b){
    const e = buffBtnMap[b.target];
    if (!e || !e.buttons[b.type]) return;
    pendingBuffs.push({ type:b.type, target:b.target });
    const btn = e.buttons[b.type];
    btn.style.background = '#f5c542';
    btn.style.color = '#222';
  });
  const nb = document.getElementById('nextRoundBtn');
  if (nb) nb.className = pendingBuffs.length ? 'nextBtn enabled' : 'nextBtn disabled';
  if (pendingBuffs.length){
    /* 不再自动跳下一回合：自动跳会关掉强化面板、打断操作
       套用后留在面板里，玩家自己点「进入下一回合」 */
    notify('已套用最佳选择（' + pendingBuffs.length + ' 项）');
  } else {
    notify('套用的最佳选择为空。');
  }
}

/* ==================== 商店 ==================== */
const SHOP_ITEMS = [
  { id:'pierce',    name:'破甲穿击', cost:10000, limit:3 },
  { id:'crit',      name:'致命一击', cost:15000, limit:1 },
  { id:'thorn',     name:'荆棘护甲', cost:12000, limit:1 },
  { id:'charge',    name:'战术充能', cost:10000, limit:1 },
  { id:'hpUp',      name:'生命扩容', cost:20000, limit:5 },
  { id:'economy',   name:'经济核心', cost:15000, limit:1 },
  { id:'iceBreak',  name:'破冰者',   cost:8000,  limit:2 },
  { id:'explosive', name:'爆裂弹头', cost:12000, limit:1 },
  { id:'gene',      name:'基因重组', cost:10000, limit:2 },
  { id:'scythe',    name:'死神之镰', cost:50000, limit:1 },
  { id:'charmMastery', name:'魅惑精通', cost:8000, limit:10 },
  { id:'precision',    name:'精确打击', cost:25000, limit:1 }
];

/* 商店通用商品随机陈列：刷新一次 1000 积分 */
let shopRoll = null;
function rollShop(){
  const avail = SHOP_ITEMS.filter(function(item){
    const isOnce = item.limit === 1;
    const owned = isOnce ? boughtOnce[item.id] : false;
    const lv = shopBuffs[item.id] || 0;
    return !(isOnce ? owned : lv >= item.limit);
  });
  /* 大哥荣耀：选了超级机枪射手 / 赤焰超级且未买，并入刷新池可刷到 */
  if ((hasRole('super') || hasRole('blaze_super')) && !spBuffs.brotherGlory){
    avail.push({ id:'brotherGlory', name:'大哥荣耀', cost:25000, limit:1, exclusive:'brotherGlory' });
  }
  shopRoll = avail.slice().sort(function(){ return Math.random() - 0.5; }).slice(0, 6);
}

function renderShop(){
  const box = document.getElementById('shopLayout');
  document.getElementById('shopScore').textContent = score;
  box.innerHTML = '';

  function addBtn(label, bg, owned, onClick){
    const b = document.createElement('button');
    if (owned){
      b.textContent = label + ' (已购)';
      b.className = 'owned';
      b.disabled = true;
    } else {
      b.textContent = label;
      b.style.background = bg;
      b.onclick = onClick;
    }
    box.appendChild(b);
  }

  /* 通用商品：随机陈列 6 件，可花 1000 积分刷新 */
  if (!shopRoll) rollShop();
  shopRoll.forEach(function(item){
    /* 专属词条（大哥荣耀等）：从刷新池抽出后按专属购买逻辑处理 */
    if (item.exclusive){
      if (spBuffs[item.exclusive]){
        addBtn(item.name, null, true, null);
      } else {
        addBtn(item.name + ' (' + item.cost + ')', '#c08000', false, function(){
          if (score < item.cost){ notify('积分不足！'); return; }
          score -= item.cost; spBuffs[item.exclusive] = true; renderShop();
        });
      }
      return;
    }
    const isOnce = (item.limit === 1);
    const owned = isOnce ? boughtOnce[item.id] : false;
    const lv = shopBuffs[item.id] || 0;
    const full = isOnce ? owned : (lv >= item.limit);
    if (full){
      addBtn(item.name, null, true, null);
    } else {
      const suffix = isOnce ? '' : ' (' + lv + '/' + item.limit + ')';
      addBtn(item.name + ' ' + item.cost + suffix, '#3a7bd5', false, function(){
        buyShopItem(item.id);
      });
    }
  });

  /* 刷新商品：1000 积分重抽一批 */
  const refreshBtn = document.createElement('button');
  refreshBtn.textContent = '刷新商品 (1000 积分)';
  refreshBtn.style.background = '#4a8a4a';
  refreshBtn.onclick = function(){
    if (score < 1000){ notify('积分不足！'); return; }
    score -= 1000;
    rollShop();
    renderShop();
  };
  box.appendChild(refreshBtn);

  /* 机枪本色 → 任何超级机枪 */
  if (hasAnySuper()){
    if (spBuffs.gunEssence >= 10) addBtn('机枪本色 10/10', null, true, null);
    else addBtn('机枪本色 ' + spBuffs.gunEssence + '/10 (500)', '#a050a0', false, function(){
      if (score < 500){ notify('积分不足！'); return; }
      score -= 500; spBuffs.gunEssence++; renderShop();
    });
  }

  /* 重击 → 场上存在铁豆机枪射手 / 铁豆超级机枪射手才刷出；每层击退概率 +5%，限购 10 次，封顶 50% */
  const ironOnField = plants.some(function(p){ return p.hp > 0 && (p.key === 'iron_gunner' || p.key === 'iron_gunner_super'); });
  if (ironOnField){
    const hv = shopBuffs.heavyHit || 0;
    if (hv >= 10) addBtn('重击 10/10', null, true, null);
    else addBtn('重击 ' + hv + '/10 (10000)', '#8a909a', false, function(){
      if (score < 10000){ notify('积分不足！'); return; }
      score -= 10000; shopBuffs.heavyHit = hv + 1; renderShop();
    });
  }

  /* 寒冰超级专属 */
  if (hasRole('ice_super')){
    if (spBuffs.coldSnap >= 10) addBtn('气温骤降 10/10', null, true, null);
    else addBtn('气温骤降 ' + spBuffs.coldSnap + '/10 (500)', '#2070c0', false, function(){
      if (score < 500){ notify('积分不足！'); return; }
      score -= 500; spBuffs.coldSnap++; renderShop();
    });

    if (spBuffs.absoluteZero) addBtn('绝对零度', null, true, null);
    else addBtn('绝对零度 (20000)', '#40a0e0', false, function(){
      if (score < 20000){ notify('积分不足！'); return; }
      score -= 20000; spBuffs.absoluteZero = true; renderShop();
    });
  }

  /* 爆炸轰鸣 → 毁灭超级 */
  if (hasRole('destroyer_super')){
    if (spBuffs.boomRoar >= 4) addBtn('爆炸轰鸣 4/4', null, true, null);
    else addBtn('爆炸轰鸣 ' + spBuffs.boomRoar + '/4 (15000)', '#7030a0', false, function(){
      if (score < 15000){ notify('积分不足！'); return; }
      score -= 15000; spBuffs.boomRoar++; renderShop();
    });
  }

  /* 力大砖飞 → 樱桃超级 */
  if (hasRole('cherry_super')){
    if (spBuffs.bruteForce) addBtn('力大砖飞', null, true, null);
    else addBtn('力大砖飞 (30000)', '#c03030', false, function(){
      if (score < 30000){ notify('积分不足！'); return; }
      score -= 30000; spBuffs.bruteForce = true; renderShop();
    });
  }

  /* 大哥荣耀已并入刷新池（见 rollShop），此处不再固定列出 */

  /* 太阳 / 月亮 */
  if (hasRole('sun_god') || hasRole('moon_god')){
    if (spBuffs.humanSun) addBtn('人造太阳', null, true, null);
    else addBtn('人造太阳 (15000)', '#c09020', false, function(){
      if (score < 15000){ notify('积分不足！'); return; }
      score -= 15000; spBuffs.humanSun = true; renderShop();
    });

    if (spBuffs.goldShine) addBtn('金光闪闪', null, true, null);
    else addBtn('金光闪闪 (20000)', '#c09020', false, function(){
      if (score < 20000){ notify('积分不足！'); return; }
      score -= 20000; spBuffs.goldShine = true; renderShop();
    });
  }

  /* 玉米 */
  if (hasRole('corn')){
    if (spBuffs.cornGreed) addBtn('玉米·无尽贪婪', null, true, null);
    else addBtn('玉米·无尽贪婪 (15000)', '#b08000', false, function(){
      if (score < 15000){ notify('积分不足！'); return; }
      score -= 15000; spBuffs.cornGreed = true; renderShop();
    });

    if (spBuffs.cornRuin) addBtn('玉米·万劫不复', null, true, null);
    else addBtn('玉米·万劫不复 (15000)', '#b08000', false, function(){
      if (score < 15000){ notify('积分不足！'); return; }
      score -= 15000; spBuffs.cornRuin = true; renderShop();
    });
  }

  /* 金蛋 */
  if (hasRole('yaochen')){
    if (spBuffs.yaoGreed) addBtn('金蛋·无尽贪婪', null, true, null);
    else addBtn('金蛋·无尽贪婪 (15000)', '#5050c0', false, function(){
      if (score < 15000){ notify('积分不足！'); return; }
      score -= 15000; spBuffs.yaoGreed = true; renderShop();
    });

    if (spBuffs.yaoRuin) addBtn('金蛋·万劫不复', null, true, null);
    else addBtn('金蛋·万劫不复 (15000)', '#5050c0', false, function(){
      if (score < 15000){ notify('积分不足！'); return; }
      score -= 15000; spBuffs.yaoRuin = true; renderShop();
    });
  }

  /* 蚀心瘴草专属词条 */
  if (hasRole('heartgrass')){
    if (spBuffs.heartFenyin) addBtn('焚心蚀骨', null, true, null);
    else addBtn('焚心蚀骨 (15000)', '#7a2a4a', false, function(){
      if (score < 15000){ notify('积分不足！'); return; }
      score -= 15000; spBuffs.heartFenyin = true; renderShop();
    });
    if (spBuffs.heartYinluo) addBtn('印落瘴爆', null, true, null);
    else addBtn('印落瘴爆 (15000)', '#4a2a7a', false, function(){
      if (score < 15000){ notify('积分不足！'); return; }
      score -= 15000; spBuffs.heartYinluo = true; renderShop();
    });
  }

  /* 究极毁灭机枪射手专属词条 */
  if (hasRole('doom_gatling')){
    if (spBuffs.doomRest) addBtn('枕戈待旦', null, true, null);
    else addBtn('枕戈待旦 (10000)', '#6a3a9a', false, function(){
      if (score < 10000){ notify('积分不足！'); return; }
      score -= 10000; spBuffs.doomRest = true; renderShop();
    });
    if (spBuffs.doomNuke) addBtn('核能威慑', null, true, null);
    else addBtn('核能威慑 (10000)', '#9a4a6a', false, function(){
      if (score < 10000){ notify('积分不足！'); return; }
      score -= 10000; spBuffs.doomNuke = true; renderShop();
    });
  }

  /* 超级冷寂寒冰菇专属词条 */
  if (hasRole('avalanche')){
    if (spBuffs.avalancheHundred) addBtn('悬冰百丈', null, true, null);
    else addBtn('悬冰百丈 (20000)', '#3a7ab0', false, function(){
      if (score < 20000){ notify('积分不足！'); return; }
      score -= 20000; spBuffs.avalancheHundred = true; avalancheStacks += 100; notify('悬冰百丈：极寒之力 +100 层！'); renderShop();
    });
    if (spBuffs.avalancheFull) addBtn('冰封千里', null, true, null);
    else addBtn('冰封千里 (25000)', '#2070c0', false, function(){
      if (score < 25000){ notify('积分不足！'); return; }
      score -= 25000; spBuffs.avalancheFull = true; renderShop();
    });
  }

  /* 超级冷寂毁灭菇专属词条：燃尽此身，2.5 万一次、限 10 次，每次记录效率 +10% */
  if (hasRole('cold_doom')){
    const drLv = spBuffs.doomRecord || 0;
    if (drLv >= 10) addBtn('燃尽此身 10/10', null, true, null);
    else addBtn('燃尽此身 ' + drLv + '/10 (25000)', '#1e5a9a', false, function(){
      if (score < 25000){ notify('积分不足！'); return; }
      score -= 25000; spBuffs.doomRecord = drLv + 1; renderShop();
    });
  }

  /* 卷涡弩炮专属词条 */
  if (hasRole('vortex')){
    if (spBuffs.vortexFury) addBtn('狂澜万丈', null, true, null);
    else addBtn('狂澜万丈 (30000)', '#2080a0', false, function(){
      if (score < 30000){ notify('积分不足！'); return; }
      score -= 30000; spBuffs.vortexFury = true; renderShop();
    });
    if (spBuffs.vortexChain) addBtn('千涡穿阵', null, true, null);
    else addBtn('千涡穿阵 (30000)', '#40a0c0', false, function(){
      if (score < 30000){ notify('积分不足！'); return; }
      score -= 30000; spBuffs.vortexChain = true; renderShop();
    });
  }

  /* 霜印冰蕊专属词条 */
  if (hasRole('frostmark')){
    if (spBuffs.frostNoCap) addBtn('霜印无涯', null, true, null);
    else addBtn('霜印无涯 (20000)', '#3060a0', false, function(){
      if (score < 20000){ notify('积分不足！'); return; }
      score -= 20000; spBuffs.frostNoCap = true; renderShop();
    });
    if (spBuffs.frostPen50) addBtn('透骨霜寒', null, true, null);
    else addBtn('透骨霜寒 (20000)', '#2070c0', false, function(){
      if (score < 20000){ notify('积分不足！'); return; }
      score -= 20000; spBuffs.frostPen50 = true; renderShop();
    });
  }

  /* 火焰机枪 / 火焰超级机枪专属：紫焰倾泻，3 万一次、限 4 次，每次紫火概率 +20%，封顶 100% */
  if (hasRole('fire') || hasRole('fire_super')){
    const fp = spBuffs.firePurple || 0;
    if (fp >= 4) addBtn('紫焰倾泻 4/4', null, true, null);
    else addBtn('紫焰倾泻 ' + fp + '/4 (30000)', '#a04080', false, function(){
      if (score < 30000){ notify('积分不足！'); return; }
      score -= 30000; spBuffs.firePurple = fp + 1; renderShop();
    });
  }

  /* 毒系专属：蒜毒骤发（两级）/ 毒瘴缠身 */
  if (hasRole('poison') || hasRole('poison_super')){
    const gb = spBuffs.garlicBurst || 0;
    if (gb >= 2){
      addBtn('蒜毒骤发 2/2', null, true, null);
    } else if (gb === 1){
      addBtn('蒜毒骤发 II (100000)', '#3a7a3a', false, function(){
        if (score < 100000){ notify('积分不足！'); return; }
        score -= 100000; spBuffs.garlicBurst = 2; renderShop();
      });
    } else {
      addBtn('蒜毒骤发 I (30000)', '#4a8a4a', false, function(){
        if (score < 30000){ notify('积分不足！'); return; }
        score -= 30000; spBuffs.garlicBurst = 1; renderShop();
      });
    }

    if (spBuffs.poisonCloudBind) addBtn('毒瘴缠身', null, true, null);
    else addBtn('毒瘴缠身 (30000)', '#2a6a3a', false, function(){
      if (score < 30000){ notify('积分不足！'); return; }
      score -= 30000; spBuffs.poisonCloudBind = true; renderShop();
    });
  }

  /* 赤焰通用词条：百步穿杨 / 烈火燎原（不选植物也刷出） */
  if (spBuffs.blazePierce) addBtn('百步穿杨', null, true, null);
  else addBtn('百步穿杨 (25000)', '#c03010', false, function(){
    if (score < 25000){ notify('积分不足！'); return; }
    score -= 25000; spBuffs.blazePierce = true; renderShop();
  });

  if (spBuffs.blazeRampage) addBtn('烈火燎原', null, true, null);
  else addBtn('烈火燎原 (30000)', '#e04000', false, function(){
    if (score < 30000){ notify('积分不足！'); return; }
    score -= 30000; spBuffs.blazeRampage = true; renderShop();
  });

  /* 通用强化词条：冰萃火炼 / 连锁玄营（各 25000） */
  if (spBuffs.iceQuench) addBtn('冰萃火炼', null, true, null);
  else addBtn('冰萃火炼 (25000)', '#3090c0', false, function(){
    if (score < 25000){ notify('积分不足！'); return; }
    score -= 25000; spBuffs.iceQuench = true; renderShop();
  });

  if (spBuffs.obsidianLink) addBtn('连锁玄营', null, true, null);
  else addBtn('连锁玄营 (25000)', '#3060a0', false, function(){
    if (score < 25000){ notify('积分不足！'); return; }
    score -= 25000; spBuffs.obsidianLink = true; renderShop();
  });
}

function buyShopItem(id){
  const item = SHOP_ITEMS.find(function(x){ return x.id === id; });
  if (!item) return;
  const isOnce = (item.limit === 1);
  const lv = shopBuffs[id] || 0;
  if (isOnce && boughtOnce[id]) return;
  if (!isOnce && lv >= item.limit) return;
  if (score < item.cost){ notify('积分不足！'); return; }
  score -= item.cost;
  if (isOnce) boughtOnce[id] = true;
  else shopBuffs[id] = lv + 1;
  if (id === 'precision'){
    notify('精确打击已购买！可在设置里切换大招弹道：散射 / 直射。');
    refreshSettingBtns();
  }
  renderShop();
}

/* ==================== 渲染 ==================== */
function drawHPBar(x, y, w, h, ratio, color){
  ratio = Math.max(0, Math.min(1, ratio));
  ctx.fillStyle = '#111';
  ctx.fillRect(x - w/2, y, w, h);
  ctx.fillStyle = color;
ctx.fillRect(x - w/2, y, w * ratio, h);
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - w/2, y, w, h);
}

function render(){
  const a = arena();

  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#2e4a24';
  ctx.fillRect(a.x, a.y, a.w, a.h);
  ctx.strokeStyle = '#777';
  ctx.lineWidth = 3;
  ctx.strokeRect(a.x, a.y, a.w, a.h);

  /* ---- 毒瘴 ---- */
  for (let i = 0; i < poisons.length; i++){
    const c = poisons[i];
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
    g.addColorStop(0, 'rgba(110,255,110,0.30)');
    g.addColorStop(0.7, 'rgba(60,180,60,0.18)');
    g.addColorStop(1, 'rgba(40,120,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI*2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,255,140,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(200,255,200,0.8)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(c.stacks + '层', c.x, c.y + 4);
ctx.textAlign = 'left';
  }

  /* ---- 卷涡弩炮螺旋 ---- */
  for (let i = 0; i < spirals.length; i++){
    const s = spirals[i];
    const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r);
    g.addColorStop(0, 'rgba(96,208,255,0.30)');
    g.addColorStop(1, 'rgba(40,100,140,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,220,255,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const rot = Date.now() / 300;
    for (let k = 0; k < 3; k++){
      const a0 = rot + k * (Math.PI * 2 / 3);
      ctx.moveTo(s.x + Math.cos(a0) * 8, s.y + Math.sin(a0) * 8);
      ctx.lineTo(s.x + Math.cos(a0) * s.r, s.y + Math.sin(a0) * s.r);
    }
    ctx.stroke();
  }

  /* ---- 黑洞：黄底 + 中间半黑，不旋转 ---- */
  for (let i = 0; i < blackholes.length; i++){
    const bh = blackholes[i];

    /* 外圈：黄色 */
    ctx.beginPath();
    ctx.arc(bh.x, bh.y, bh.r, 0, Math.PI*2);
    ctx.fillStyle = '#ffcc33';
    ctx.fill();

    /* 中间：上半纯黑半圆 */
    ctx.beginPath();
    ctx.arc(bh.x, bh.y, bh.r * 0.82, Math.PI, Math.PI*2);
    ctx.closePath();
    ctx.fillStyle = '#000';
    ctx.fill();

    /* 下半：黑到黄的渐变 */
    ctx.beginPath();
    ctx.arc(bh.x, bh.y, bh.r * 0.82, 0, Math.PI);
    ctx.closePath();
    const bhg = ctx.createRadialGradient(
      bh.x, bh.y, bh.r * 0.2,
      bh.x, bh.y, bh.r * 0.82
    );
    bhg.addColorStop(0, 'rgba(0,0,0,0.85)');
    bhg.addColorStop(1, 'rgba(255,204,51,0.15)');
    ctx.fillStyle = bhg;
    ctx.fill();

    /* 中心黑核心 */
    ctx.beginPath();
    ctx.arc(bh.x, bh.y, bh.r * 0.22, 0, Math.PI*2);
    ctx.fillStyle = '#000';
    ctx.fill();

    /* 外边框 */
    ctx.beginPath();
    ctx.arc(bh.x, bh.y, bh.r, 0, Math.PI*2);
    ctx.strokeStyle = '#ffe680';
    ctx.lineWidth = 3;
    ctx.stroke();
  }


  /* ---- 特效（设置里关闭特效时整块跳过，防卡顿） ---- */
  if (settings.showEffects){
    for (let i = 0; i < effects.length; i++){
      const e = effects[i];
if (e.type === 'circle'){
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI*2);
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = e.life / e.maxLife;
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (e.type === 'text' || e.type === 'floatText'){
      ctx.globalAlpha = e.life / e.maxLife;
      ctx.fillStyle = e.color;
      ctx.font = 'bold 20px sans-serif';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3;
      ctx.strokeText(e.text, e.x - 15, e.y);
      ctx.fillText(e.text, e.x - 15, e.y);
      ctx.globalAlpha = 1;
    }
    }
  }

  /* ---- 子弹 ---- */
  for (let i = 0; i < bullets.length; i++){
    const b = bullets[i];
    const r = b.big ? 14 : BULLET_R;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, Math.PI*2);
    if (b.type === 'fire_p') ctx.fillStyle = '#b060ff';
    else if (b.type === 'fire_y') ctx.fillStyle = '#ffe040';
    else if (b.type.indexOf('fire') >= 0) ctx.fillStyle = '#ff6020';
    else if (b.type.indexOf('ice') >= 0) ctx.fillStyle = '#60a0ff';
    else if (b.type.indexOf('charm') >= 0) ctx.fillStyle = '#ff90d0';
    else if (b.type.indexOf('blaze') >= 0) ctx.fillStyle = '#ff4500';
else if (b.type.indexOf('poison') >= 0) ctx.fillStyle = '#80ff80';
    else if (b.type === 'sun') ctx.fillStyle = '#ffdd44';
    else if (b.type === 'moon') ctx.fillStyle = '#a0c0ff';
    else if (b.type === 'corn') ctx.fillStyle = '#e0c020';
    else if (b.type === 'heart_pearl') ctx.fillStyle = '#c040e0';
    else if (b.type === 'heart_soul') ctx.fillStyle = '#7010a0';
    else if (b.type === 'vortex') ctx.fillStyle = '#60d0ff';
    else if (b.type === 'iron') ctx.fillStyle = '#b8bcc4';
    else ctx.fillStyle = b.color;
    ctx.fill();
    ctx.strokeStyle = b.big ? '#ffdd44' : '#fff';
    ctx.lineWidth = b.big ? 3 : 1.2;
    ctx.stroke();
  }

  /* ---- 敌方铁豌豆（灰银色实体 #b8bcc4） ---- */
  for (let i = 0; i < enemyBullets.length; i++){
    const eb = enemyBullets[i];
    ctx.beginPath();
    ctx.arc(eb.x, eb.y, BULLET_R, 0, Math.PI*2);
    ctx.fillStyle = '#b8bcc4';
    ctx.fill();
    ctx.strokeStyle = '#7a828c';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    /* 高光小点，体现金属感 */
    ctx.beginPath();
    ctx.arc(eb.x - 2, eb.y - 2, 1.8, 0, Math.PI*2);
    ctx.fillStyle = '#eef1f5';
    ctx.fill();
  }

  /* ---- 植物 ---- */
  for (let i = 0; i < plants.length; i++){
    const p = plants[i];
    if (p.hp <= 0) continue;

    if (p.ult){
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 8, 0, Math.PI*2);
      ctx.strokeStyle = '#ffdd44';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (p.shield > 0){
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 5, 0, Math.PI*2);
      ctx.strokeStyle = '#8080ff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI*2);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.strokeStyle = p.glow;
ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.shortName || p.name.slice(0, 2), p.x, p.y + 4);
    ctx.textAlign = 'left';

    if (settings.showHpBar){
      drawHPBar(p.x, p.y - p.r - 12, 50, 5, p.hp / p.maxHp, '#5cb85c');
      /* 护盾在血条上叠加显示：蓝色细条，按 shield / shieldCap（无 cap 时按 maxHp） */
      if (p.shield > 0){
        const sc = p.shieldCap || p.maxHp;
        const sRatio = Math.max(0, Math.min(1, p.shield / sc));
        ctx.fillStyle = '#3f8cff';
        ctx.fillRect(p.x - 25, p.y - p.r - 18, 50 * sRatio, 3);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.strokeRect(p.x - 25, p.y - p.r - 18, 50, 3);
      }
    }
  }

  /* ---- 僵尸 ---- */
  for (let i = 0; i < zombies.length; i++){
    const z = zombies[i];
    if (z.dead && z.ashFreeze <= 0) continue;

    const ghost = z.ashGrey;
    ctx.globalAlpha = ghost ? 0.55 : 1;

    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI*2);
    if (ghost) ctx.fillStyle = '#555';
    else if (z.isSpecialCharm) ctx.fillStyle = '#8a1f5e';
    else if (z.isCharmed) ctx.fillStyle = '#d050a0';
    else if (z.freezeTimer > 0) ctx.fillStyle = '#60a0ff';
    else ctx.fillStyle = z.color;
    ctx.fill();

    let border = z.glow;
    if (z.fireTimer > 0) border = '#ff6020';
    if (z.blazeTimer > 0) border = '#ff0000';
    if (ghost) border = '#ddd';
    ctx.strokeStyle = border;
    ctx.lineWidth = (z.fireTimer > 0 || z.blazeTimer > 0) ? 4 : 3.5;
ctx.stroke();

    if (z.leaderArmor > 0){
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r + 5, 0, Math.PI*2);
      ctx.strokeStyle = 'rgba(255,60,60,0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    /* 燃烧层数：橙色细环，层数越多越亮 */
    if (z.burnStack > 0){
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r + 3, 0, Math.PI*2);
      ctx.strokeStyle = 'rgba(255,170,40,' + Math.min(0.9, 0.25 + z.burnStack * 0.07) + ')';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    /* 眼睛 */
    if (!z.isCharmed){
      const eyeColor = ghost ? '#fff' : '#fff';
      const pupil = ghost ? '#fff' : '#222';
      ctx.fillStyle = eyeColor;
      ctx.beginPath(); ctx.arc(z.x - 10, z.y - 8, 6, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(z.x + 10, z.y - 8, 6, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = pupil;
      ctx.beginPath(); ctx.arc(z.x - 10, z.y - 8, 2.5, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(z.x + 10, z.y - 8, 2.5, 0, Math.PI*2); ctx.fill();
    }

    /* 三层血条：只显示当前层 */
    if (settings.showHpBar && !z.isCharmed){
      let drawn = false;
      for (let k = 0; k < z.layers.length; k++){
        const L = z.layers[k];
        if (L.hp > 0){
          drawHPBar(z.x, z.y - z.r - 14, 80, 6, L.hp / L.max, L.color);
drawn = true;
          break;
        }
      }
      if (!drawn && z.leaderArmor > 0 && z.maxArmor > 0){
        drawHPBar(z.x, z.y - z.r - 14, 80, 6, z.leaderArmor / z.maxArmor, '#ff4444');
        drawn = true;
      }
      if (!drawn){
        /* 本体红条：显示血量 barHp 每帧平滑逼近真实血量，大伤害缓缓下降，
           不会瞬间扣到底或出现空槽；护甲条/层条逻辑不动 */
        if (z.barHp === undefined || z.barHp === null) z.barHp = z.hp;
        z.barHp += (z.hp - z.barHp) * 0.15;
        if (Math.abs(z.barHp - z.hp) < Math.max(1, z.maxHp * 0.001)) z.barHp = z.hp;
        const mh = z.maxHp > 0 ? z.maxHp : 1;
        drawHPBar(z.x, z.y - z.r - 14, 80, 6, z.barHp / mh, '#d9534f');
      }
    }

    /* 所有魅惑僵尸（普通/特种/武装）均不画血条 */

    ctx.globalAlpha = 1;
  }

  /* ---- 顶部魅惑进度条 ---- */
  const charmedAlive = zombies.filter(function(z){ return !z.dead && z.isCharmed; });
  if (charmedAlive.length > 0){
    const totalMax = charmedAlive.reduce(function(s, z){ return s + z.maxHp; }, 0);
    const totalCur = charmedAlive.reduce(function(s, z){ return s + Math.max(0, z.hp); }, 0);
    const bw = 300, bh = 16, bx = W/2 - bw/2, by = 11;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#ff90d0';
    ctx.fillRect(bx, by, bw * (totalCur / Math.max(1, totalMax)), bh);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = '#fff';
ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('魅惑僵尸: ' + charmedAlive.length + ' | ' + fmt(totalCur) + '/' + fmt(totalMax), W/2, by + 12);
    ctx.textAlign = 'left';
  }

  /* ---- 太阳 / 月亮 UI ---- */
  function drawOrbIcon(cx, cy, r, isSun, life){
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI*2);
    ctx.fillStyle = isSun ? '#ffcc33' : '#7fa8ff';
    ctx.fill();
    ctx.strokeStyle = isSun ? '#fff3b0' : '#d0e0ff';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (isSun){
      ctx.strokeStyle = '#ffe680';
      ctx.lineWidth = 2;
      for (let k = 0; k < 8; k++){
        const ang = (Math.PI/4) * k + Date.now()/1500;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang)*(r+2), cy + Math.sin(ang)*(r+2));
        ctx.lineTo(cx + Math.cos(ang)*(r+7), cy + Math.sin(ang)*(r+7));
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.arc(cx - r*0.18, cy, r*0.62, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fill();
    }

    const bw = 46, bh2 = 5;
    const bx = cx - bw/2, by = cy + r + 6;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(bx, by, bw, bh2);
    ctx.fillStyle = isSun ? '#ffdd44' : '#60a0ff';
    ctx.fillRect(bx, by, bw * Math.max(0, life/15000), bh2);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, bh2);

    ctx.fillStyle = '#ddd';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((life/1000).toFixed(1) + 's', cx, by + bh2 + 12);
    ctx.textAlign = 'left';
  }

  const iconBaseY = trainingMode ? H - 260 : H - 70;
  if (sunOrbLife > 0)  drawOrbIcon(W/2 - 70, iconBaseY, 22, true,  sunOrbLife);
  if (moonOrbLife > 0) drawOrbIcon(W/2 + 70, iconBaseY, 22, false, moonOrbLife);


  /* ---- 左右游玩数值面板（隐藏面板开关控制显隐；原版小字号） ---- */
  if (settings.showDetails){
  const PANEL_TOP = PAD + 8;
  const px = PAD + 9, py = PANEL_TOP, pw = panelW();
  const fL = 14, fM = 12, fS = 11;
  const lhL = 20, lhM = 20, lhS = 15;

  /* 先把要画的行收集起来，再按行数算面板高度，字变大也不会溢出框外 */
  const lines = [];
  lines.push({ t: trainingMode ? '训练模式' : ('第 ' + round + ' 回合'), f:'bold ' + fL + 'px sans-serif', c:'#f5c542', h:lhL });
  if (trainingMode){
    lines.push({ t: '木桩 10 亿血', f:'bold ' + fM + 'px sans-serif', c:'#88ff88', h:lhM });
  } else {
    lines.push({ t: '积分: ' + score, f:'bold ' + fM + 'px sans-serif', c:'#88ff88', h:lhM });
    lines.push({ t: '阳光: ' + Math.floor(sun), f:'bold ' + fM + 'px sans-serif', c:'#88ff88', h:lhM });
  }

  for (let i = 0; i < plants.length; i++){
    const p = plants[i];
    if (p.hp <= 0) continue;
    lines.push({ t: p.name, f:'bold ' + fM + 'px sans-serif', c:p.glow, h:lhM });
    lines.push({ t: '血量: ' + Math.ceil(p.hp) + '/' + Math.ceil(p.maxHp), f: fS + 'px sans-serif', c:'#ccc', h:lhS });
    if (p.obsidianFort)
      lines.push({ t: '记录值: ' + Math.ceil(p.recorded), f: fS + 'px sans-serif', c:'#ffaa66', h:lhS });
    if (p.damage > 0 && p.key !== 'fire' && p.key !== 'fire_super'){
      lines.push({ t: '伤害: ' + p.damage.toFixed(0), f: fS + 'px sans-serif', c:'#ccc', h:lhS });
      lines.push({ t: '攻速: ' + (p.groupTime/1000).toFixed(1) + '秒/组', f: fS + 'px sans-serif', c:'#ccc', h:lhS });
    }
    /* 火焰机枪 / 火焰超级机枪：紫火、黄火单发与当前概率 */
    if (p.key === 'fire' || p.key === 'fire_super'){
      const pc = Math.min(1, (p.key === 'fire' ? 0.75 : 0.25) + 0.20 * (spBuffs.firePurple || 0));
      const pd = (p.key === 'fire' ? 3200 : 3600) * (p.dmgRatio || 1);
      const yd = (p.key === 'fire' ? 800 : 1200) * (p.dmgRatio || 1);
      lines.push({ t: '紫火: ' + pd.toFixed(0) + '（' + Math.round(pc*100) + '%）', f: fS + 'px sans-serif', c:'#c080ff', h:lhS });
      if (pc < 1) lines.push({ t: '黄火: ' + yd.toFixed(0) + '（' + Math.round((1-pc)*100) + '%）', f: fS + 'px sans-serif', c:'#ffe040', h:lhS });
      lines.push({ t: '攻速: ' + (p.groupTime/1000).toFixed(1) + '秒/组', f: fS + 'px sans-serif', c:'#ccc', h:lhS });
    }
    /* 毒系：蒜毒上限与毒瘴状态 */
    if (p.isPoison){
      const cap = poisonStackCap();
      lines.push({ t: '蒜毒上限: ' + (cap === Infinity ? '无上限' : cap), f: fS + 'px sans-serif', c:'#a0ffa0', h:lhS });
      lines.push({ t: '毒瘴: ' + poisons.length + '/' + poisonCloudMax() + (spBuffs.poisonCloudBind ? '（0.5秒×2）' : '（1.5秒）'), f: fS + 'px sans-serif', c:'#a0ffa0', h:lhS });
    }
    /* 超级冷寂寒冰菇：极寒之力层数与加成 */
    if (p.isAvalanche){
      lines.push({ t: '极寒之力: ' + avalancheStacks + '层', f: fS + 'px sans-serif', c:'#a0e0ff', h:lhS });
      lines.push({ t: '伤害+' + (avalancheStacks*8) + '%', f: fS + 'px sans-serif', c:'#80ffc0', h:lhS });
      lines.push({ t: '攻速+' + (Math.min(avalancheStacks,200)*5) + '%', f: fS + 'px sans-serif', c:'#80ffc0', h:lhS });
      lines.push({ t: '溅射范围: ' + (75*(1+0.05*Math.min(avalancheStacks,200))*(boughtOnce.explosive?1.5:1)).toFixed(0) + 'px', f: fS + 'px sans-serif', c:'#80ffc0', h:lhS });
    }
    /* 霜印冰蕊：霜印词条状态 */
    if (p.isFrostMark){
      lines.push({ t: '霜印: 每层冰系易伤 +' + (spBuffs.frostPen50 ? 50 : 15) + '%' + (spBuffs.frostNoCap ? '（无上限）' : '（上限6层）'), f: fS + 'px sans-serif', c:'#90d0ff', h:lhS });
    }
    /* 超级冷寂毁灭菇：记录值无上限，10 万只是触发线 */
    if (p.isSuperDoom){
      lines.push({ t: '记录值: ' + fmt(doomRecord) + '（无上限）', f: fS + 'px sans-serif', c:'#b0e8ff', h:lhS });
      lines.push({ t: '触发线: ' + fmt(DOOM_MIN_RECORD), f: fS + 'px sans-serif', c:'#80ffc0', h:lhS });
      lines.push({ t: '记录效率: ' + Math.round(doomRecordRate() * 100) + '%', f: fS + 'px sans-serif', c:'#80ffc0', h:lhS });
    }
    if (p.shield > 0) lines.push({ t: '护盾: ' + Math.ceil(p.shield), f: fS + 'px sans-serif', c:'#8080ff', h:lhS });
    if (p.isSunGod && sunOrbLife > 0)
      lines.push({ t: '太阳: 1（剩 ' + (sunOrbLife/1000).toFixed(1) + 's）', f: fS + 'px sans-serif', c:'#ffdd44', h:lhS });
    if (p.isMoonGod && moonOrbLife > 0)
      lines.push({ t: '月亮: 1（剩 ' + (moonOrbLife/1000).toFixed(1) + 's）', f: fS + 'px sans-serif', c:'#60a0ff', h:lhS });
    if (p.isYaochen && p.holeState === 'cooling')
      lines.push({ t: '开洞冷却: ' + (p.holeTimer/1000).toFixed(1) + 's', f: fS + 'px sans-serif', c:'#8888ff', h:lhS });

    if (getBuff(p.key, 'speed') > 0)
      lines.push({ t: '速度+' + getBuff(p.key,'speed')*30 + '%', f: fS + 'px sans-serif', c:'#88aaff', h:lhS });
    if (getBuff(p.key, 'power') > 0){
      const m = p.key === 'cherry_super' ? 80 : 60;
      lines.push({ t: '力量+' + getBuff(p.key,'power')*m + '%', f: fS + 'px sans-serif', c:'#88aaff', h:lhS });
    }
    if (getBuff(p.key, 'hp') > 0)
      lines.push({ t: '生命+' + getBuff(p.key,'hp')*40 + '%', f: fS + 'px sans-serif', c:'#88aaff', h:lhS });

    lines.push({ t:'', f: fS + 'px sans-serif', c:'#000', h:7 });
  }

  /* 面板高度跟随文字：顶边距 20 + 各行高 + 底边距 14，最多不超过屏高 */
  let ph = 20;
  for (let i = 0; i < lines.length; i++) ph += lines[i].h;
  ph += 14;
  ph = Math.min(H - 40, Math.max(60, ph));

  ctx.fillStyle = 'rgba(0,0,0,0.78)';
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 1;
  ctx.strokeRect(px, py, pw, ph);

  let ly = py + 20;
  for (let i = 0; i < lines.length; i++){
    const L = lines[i];
    ly += L.h;
    if (!L.t) continue;
    ctx.fillStyle = L.c;
    ctx.font = L.f;
    ctx.fillText(L.t, px + 11, ly);
  }

  /* ---- 右侧僵尸面板（减伤统一显示在僵尸方门框内） ---- */
  const zw = panelW(), zx = W - PAD - 9 - zw, zy = PANEL_TOP;
  const visibleZ = zombies.filter(function(z){ return !z.dead && !z.isCharmed; });
  const obsAlive = zombies.some(function(z){ return z.obsidianLeader && !z.dead; });
  const stageCarAlive = zombies.some(function(z){ return z.stageCar && !z.dead; });
  const generalAlive = zombies.some(function(z){ return z.leader && !z.dead; });
  /* 红眼巨人 10% 减伤只作用于自身，不并入群体，面板不显示；
     群体减伤＝黑曜石巨人 90% + 舞王光环（黑曜石场地内 2% / 否则 20%），合计封顶 99% */
  const totalRed = Math.min(0.99, (obsAlive ? 0.9 : 0) + (stageCarAlive ? (obsAlive ? 0.02 : 0.2) : 0));
  /* 群体护甲：难度每回合叠加 + 将军光环 + 黑曜石巨人词条，实时变化 */
  const generalArmor = 400 * (zombieBuffs.ghostBanner ? 2 : 1);
  const diffArmor = diffCfg().armor * round;
  const groupArmor = diffArmor + (generalAlive ? generalArmor : 0) + (zombieBuffs.obsidianArmor && obsAlive ? 1000 : 0);
  /* 右侧面板高度跟随文字：先量出文字底，再画框 */
  let zMeasure = zy + 42;
  if (totalRed > 0 || groupArmor > 0) zMeasure += 18;
  for (let i = 0; i < visibleZ.length; i++){
    const zm = visibleZ[i];
    zMeasure += 18 + 15;
    if (zm.freezeTimer > 0) zMeasure += 15;
    if (zm.frostMark > 0) zMeasure += 15;
    zMeasure += 4;
  }
  const zh = Math.min(H - 40, Math.max(60, zMeasure - zy + 14));
  ctx.fillStyle = 'rgba(0,0,0,0.78)';
  ctx.fillRect(zx, zy, zw, zh);
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 1;
  ctx.strokeRect(zx, zy, zw, zh);
  ctx.fillStyle = '#b090c0';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('敌方僵尸', zx + 11, zy + 20);

  let zly = zy + 42;
  if (totalRed > 0 || groupArmor > 0){
    ctx.font = '11px sans-serif';
    if (totalRed > 0){
      ctx.fillStyle = '#ff9090';
      ctx.fillText('减伤: ' + Math.round(totalRed * 100) + '%', zx + 11, zly);
    }
    if (groupArmor > 0){
      ctx.fillStyle = '#90d0ff';
      ctx.fillText('护甲: ' + fmt(groupArmor), zx + 11 + (totalRed > 0 ? 90 : 0), zly);
    }
    zly += 18;
  }
  for (let i = 0; i < visibleZ.length; i++){
    const z = visibleZ[i];
    const total = z.hp + z.layers.reduce(function(s, L){ return s + L.hp; }, 0) + z.leaderArmor;
    ctx.fillStyle = z.isDummy ? '#ffdd88' : '#ccc';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(z.name, zx + 11, zly);
    zly += 18;
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#aaa';
    ctx.fillText(fmt(total), zx + 11, zly);
    zly += 15;
    if (z.freezeTimer > 0){
      ctx.fillStyle = '#60a0ff';
      ctx.fillText('冰冻中', zx + 11, zly);
      zly += 15;
    }
    if (z.frostMark > 0){
      ctx.fillStyle = '#90d0ff';
      ctx.fillText('霜印 ' + z.frostMark + '层 (+' + Math.round(z.frostMark * (spBuffs.frostPen50 ? 50 : 15)) + '%)', zx + 11, zly);
      zly += 15;
    }
    zly += 4;
  }
  }

  /* ---- 训练模式 HUD ---- */
  if (trainingMode) updateTrainHud();

  /* ---- 伤害统计 ---- */
  /* ---- 伤害统计：仅在数值变化时重绘 DOM，避免每帧 innerHTML 重排造成卡顿 ---- */
  if (statsDirty){
    statsDirty = false;
    document.getElementById('statsList').innerHTML = Object.keys(damageStats).map(function(k){
      return '<div class="stat-row"><span>' + k + ':</span><span>' + fmt(damageStats[k]) + '</span></div>';
    }).join('');
    document.getElementById('statsTotal').innerHTML =
      '<span>总伤害:</span><span>' + fmt(totalDamage) + '</span>';
  }
}

/* ---- 启动 ---- */
plants = [];
zombies = [];
initRound = initRound;
requestAnimationFrame(function(t){ lastTime = t; loop(t); });