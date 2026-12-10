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
/* 左右上角数值面板宽度：字放大 50% 后要更宽才装得下 */
function panelW(){ return Math.min(240, W * 0.42); }
const PLANT_R = 22, DEF_R = 32, ZOMBIE_R = 32, BULLET_R = 7;
const ZOMBIE_SPEED = 0.05, BULLET_SPEED = 0.6, BITE_INTERVAL = 1000, MIN_ATTACK_GAP = 50;
const SUN_CAP = 15000;

let settings = { showDmgText:true, showHpBar:true, showDetails:false };
function toggleSetting(k){ settings[k] = !settings[k]; }
function togglePanel(id){
  const p = document.getElementById(id);
  p.style.display = p.style.display === 'block' ? 'none' : 'block';
}
function toggleStats(){
  const p = document.getElementById('statsPopup');
  p.style.display = p.style.display === 'block' ? 'none' : 'block';
}

/* ==================== 图鉴 ==================== */
/* 想加条目：在对应分类的 items 里加一行 { name:'名字', desc:['第一行','第二行'] } */
/* 注意：文字里不要出现英文引号，用中文「」代替 */
const CODEX = [
  {
    cat: '一、基础规则',
    items: [
      { name: '选人与开局', desc: [
        '· 普通模式最多选 2 个植物；勾选困难模式后可选 3 个。',
        '· 开局站在左侧，攻击植物从后排往前排，防御植物排在攻击植物右侧。',
        '· 初始积分 2000、初始阳光 2000，阳光上限 15000。'
      ]},
      { name: '回合结算与积分', desc: [
        '· 每回合胜利的积分奖励：普通 500 / 困难 1000。',
        '· 经济核心：奖励 ×2，并把等额积分同时加进阳光。',
        '· 积分暴涨：在基础奖励上再 +500%，与经济核心叠乘。',
        '· 第 10 轮之后积分暴涨每轮 -10%，最低保底每轮 100。'
      ]},
      { name: '刷怪规则', desc: [
        '· 数量 = min(10, 3 + 回合数/2)，同一种僵尸最多同时 2 只。',
        '· 第 1~2 回合不会出现任何巨人。',
        '· 第 10、20、30…回合额外刷 1 只黑将军，不占刷怪名额。'
      ]},
      { name: '僵尸成长', desc: [
        '· 普通模式：第 N 回合血量 = 基础 × (1 + 0.2 × (N-1))。',
        '· 困难模式：第 N 回合血量 = 基础 × (1 + 1.5 × (N-1))，壳层血量一起放大。',
        '· 僵尸啃咬伤害不随回合成长，只有黑将军自己会翻倍。'
      ]},
      { name: '加成公式', desc: [
        '· 攻速：每层 +30%（出手间隔连续除以 1.3）。',
        '· 力量：每层 +60%；樱桃系每层 +80%（全场最高）。',
        '· 血量：每层 +40%；生命扩容每层再 +100%（满 5 层 = 6 倍血）。',
        '· 基因重组：每层间隔 ÷1.15、伤害 ×1.2。',
        '· 以上加成互相乘算，先叠攻速再叠伤害，实际 DPS 是乘积关系。'
      ]}
    ]
  },

  {
    cat: '二、普通植物',
    items: [
      { name: '毁灭机枪', desc: [
        '· 面板：300 血 / 2 秒一组 / 4 发 / 单发 400。',
        '· 大弹：每第 16 发变成超大弹，2500 × 力量，爆炸半径 70。',
        '· 代价：打完大弹会清空当前弹组，强制休息 4 秒（战术充能减到 2 秒）。',
        '· 吃词条：致命一击、破甲穿击、基因重组、生命扩容、爆裂弹头。',
        '· 定位：中期主力，DPS 高但有 4 秒真空，需要坚果顶住这一波。'
      ]},
      { name: '樱桃机枪', desc: [
        '· 面板：300 血 / 2 秒一组 / 4 发 / 单发 600，每发范围爆炸。',
        '· 爆炸半径 35，溅射伤害与本体相同，不衰减。',
        '· 力量成长 80%/层，全场最高。',
        '· 力大砖飞：樱桃系爆炸伤害 ×4（30000 分）。',
        '· 弱点：打分散的单只僵尸偏慢，靠群怪点爆发。'
      ]},
      { name: '魅惑机枪', desc: [
        '· 面板：300 血 / 1.5 秒一组 / 4 发 / 单发 80。',
        '· 每发命中 5% 概率把该僵尸变成我方魅惑僵尸。',
        '· 魅惑僵尸：240 血 / 啃 50，随回合成长，会主动攻击敌方僵尸。',
        '· 巨人、首领同样能被魅惑（价值最高的目标）。',
        '· 弱点：本体伤害极低，全靠滚雪球，前 3 回合很难受。'
      ]},
      { name: '火焰机枪', desc: [
        '· 面板：300 血 / 1.5 秒一组 / 4 发 / 单发 120。',
        '· 命中挂 1 秒火焰标记，并溅射最近 5 只：35/30/25/20/15 × (单发伤害/40)。',
        '· 火焰弹命中会清掉冰冻（冰火互斥，别和寒冰一起上）。',
        '· 定位：清群，配合毒瘴和黑洞叠范围伤害。'
      ]},
      { name: '寒冰机枪', desc: [
        '· 面板：300 血 / 1.5 秒一组 / 4 发 / 单发 80。',
        '· 每发 +20 冰冻值，命中同时挂 5 秒减速。',
        '· 冻结中受到的伤害 ×4，绝对零度时 ×16。',
        '· 命中会清掉红温和火焰标记（和赤焰一起上会互相拆台）。',
        '· 定身固定 4 秒，破冰者 1 层起变 6 秒。'
      ]},
      { name: '毒机枪', desc: [
        '· 面板：300 血 / 1.5 秒一组 / 4 发 / 单发 120。',
        '· 每发叠 1 层蒜毒，并在命中点生成毒瘴。',
        '· 毒瘴每 250ms 对圈内僵尸造成 20 × 层数 × (1 + 0.6 × 毒力量层)。',
        '· 全场最多同时 2 个毒瘴，半径上限 300、层数上限 60。',
        '· 定位：站桩叠层，打得越久越疼，适合配坚果拖时间。'
      ]},
      { name: '坍缩玉米投手', desc: [
        '· 面板：300 血 / 2.5 秒一发 / 单发 200。',
        '· 75% 黄油：只对无壳、非巨人、非首领生效，直接把当前血量 ×0.7。',
        '· 25% 生成黑洞（见机制章节）。',
        '· 专属：玉米·无尽贪婪（转化率 ×1.2）、玉米·万劫不复（范围、拉扯、减速全增强）。'
      ]}
    ]
  },

  {
    cat: '三、超级机枪（可开大招）',
    items: [
      { name: '大招通用规则', desc: [
        '· 每次开火有概率触发，触发后持续 6 秒。',
        '· 大招射速 25 发/秒 × 攻速加成，期间受伤 ×0.2 并回满一次血。',
        '· 基础概率 2%，机枪本色每层 +5%（10 层 = 52%）。',
        '· 大哥荣耀（神化）：概率 ×3 再 +23%，全部伤害 ×3。'
      ]},
      { name: '超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 80。',
        '· 大招子弹随机四选一：25% 普通 80 / 25% 魅惑 30 / 25% 火焰 40 / 25% 寒冰 30。',
        '· 能吃大哥荣耀，是性价比最高的神化底子。'
      ]},
      { name: '寒冰超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 160，每发带冰冻。',
        '· 大招连发冰弹，冻结中 ×4（绝对零度 ×16）。',
        '· 专属：气温骤降（每层阈值 -15，满 10 层 -150）、绝对零度（偶数次冰冻引爆 5000 真伤）。'
      ]},
      { name: '樱桃超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 600 范围爆炸。',
        '· 大招连发樱桃弹，清群效率全场第一。',
        '· 专属：力大砖飞（爆炸伤害 ×4）。'
      ]},
      { name: '毁灭超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 400 大弹。',
        '· 每 8 发追加一颗 2500 大弹；爆炸轰鸣每层 -2（最低 1 发）。',
        '· 和普通毁灭不同，它打完大弹不强制休息。',
        '· 专属：爆炸轰鸣。'
      ]},
      { name: '赤焰机枪（浴火）', desc: [
        '· 面板：300 血 / 2 秒一组 / 4 发 / 单发 250。',
        '· 命中挂红温（一直存在，被冰弹清除），红温怪受到的伤害 ×1.6。',
        '· 红温怪死亡触发连环尸爆：半径 50 内 2000 伤害，红温状态下的怪吃 3200。',
        '· 红温穿透：红温弹撞到已经红温的怪能穿过去，最多穿 2 个，一颗弹只结算一次伤害。'
      ]},
      { name: '赤焰超级机枪射手', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 400 红温弹。',
        '· 大招连发红温弹，每发都挂红温。',
        '· 继承红温穿透；大哥荣耀后单发 1200，且红温增伤照吃。',
        '· 现在最强的一手：先铺红温再穿透，一次能清两排。'
      ]},
      { name: '蒜毒超级机枪', desc: [
        '· 面板：300 血 / 2 秒一组 / 6 发 / 单发 180，叠蒜毒。',
        '· 大招连发毒弹，一次大招能把毒瘴拉到接近满层。',
        '· 和毒机枪一起上，毒瘴层数叠得非常快。'
      ]}
    ]
  },

  {
    cat: '四、防御与特殊植物',
    items: [
      { name: '黑曜石坚果', desc: [
        '· 24000 血，每次受击最多吃 1000。',
        '· 每 15 秒回 1500 + 最大血量的 10%。',
        '· 纯挡刀，没有反伤，适合当第一道墙。'
      ]},
      { name: '玄钢坚果', desc: [
        '· 16000 血，每次受击最多吃 1000。',
        '· 每 15 秒回 1500。',
        '· 被啃时对身边僵尸反伤 10% × 力量层，越叠力量越疼。'
      ]},
      { name: '曜辰坚果（金蛋）', desc: [
        '· 20000 血，每次受击最多吃 1000，不会被一口秒杀。',
        '· 开洞：冷却 5 秒 → 在右侧生成黑洞 → 坍缩后再冷却 5 秒。',
        '· 濒死回溯：血量归零时回 50% 血 + 一层等于最大血的盾，CD 10 秒，冷却期减伤 33%。',
        '· 盾超过最大血 34% 时，每 2 秒消耗 1/3 盾，对半径 120 内造成 3 倍真实伤害（正在啃的怪 10 倍）。',
        '· 血满后护盾上限临时升到 2 倍血，超出部分每秒流失 10%。',
        '· 专属：金蛋·无尽贪婪（开洞再减伤 33%、坍缩按伤害 50% 回盾）、金蛋·万劫不复（盾效率 ×1.25、黑洞成长更快）。'
      ]},
      { name: '玄钢地刺', desc: [
        '· 8000 血，每 0.5 秒对同格僵尸造成 2 次 600 × 力量的伤害。',
        '· 僵尸离开本格会挂 4 秒流血。',
        '· 不阻挡僵尸前进，可以塞在坚果后面白嫖伤害。'
      ]},
      { name: '太阳神', desc: [
        '· 面板：300 血 / 2 秒一组 / 5 发 / 单发 300。',
        '· 每 30 发（人造太阳后 15 发）召唤太阳球 15 秒，全场唯一。',
        '· 太阳球每 0.5 秒对全场真伤 100 + 400 × 太阳神数量。',
        '· 阳光超过 15000 时伤害 ×2 并额外扣 250 阳光；太阳在场每秒扣 250 阳光（锁 15000）。',
        '· 金光闪闪 ×2，人造太阳 ×4。',
        '· 普攻命中时若阳光超过 15000，最多消耗 1000 阳光，每点换 10 点伤害。'
      ]},
      { name: '月亮神', desc: [
        '· 面板：300 血 / 2 秒一组 / 5 发 / 单发 150。',
        '· 每 30 发召唤月亮球 15 秒，每秒给全场植物回血 100。',
        '· 血量低于 50% 的植物回血 ×3；场上有太阳时 ×2；金光 ×2，人造太阳 ×3。',
        '· 定位：续航，配高血量坚果和长回合。'
      ]}
    ]
  },

  {
    cat: '五、商店通用词条',
    items: [
      { name: '破甲穿击　10000（限 3 层）', desc: [
        '· 每层无视 10% 护甲，满 3 层 30%。',
        '· 结算方式是伤害 ×(1+30%) 后再扣壳，所以打铁桶、黑橄榄壳特别明显。'
      ]},
      { name: '致命一击　15000（限 1 次）', desc: [
        '· 每发子弹独立判定 20% 概率暴击，伤害 ×2，飘字变黄并带感叹号。',
        '· 对真伤、尸爆、毒瘴无效，只作用于子弹本体。'
      ]},
      { name: '荆棘护甲　12000（限 1 次）', desc: [
        '· 被啃咬时反弹本次伤害的 50% 真实伤害，无视对方护甲。',
        '· 对黑将军啃防御植物的大型伤害同样生效。'
      ]},
      { name: '战术充能　10000（限 1 次）', desc: [
        '· 大招后的强制休息从 4000ms → 2000ms，大招结束后的收招从 500ms → 250ms。',
        '· 每株植物开局有 1.5 秒无敌金身，防第一波贴脸。',
        '· 大弹后的强制休息也从 4 秒 → 2 秒。'
      ]},
      { name: '生命扩容　20000（限 5 层）', desc: [
        '· 每层 +100% 血量，满 5 层等于 6 倍血。',
        '· 只加植物本体，不影响坚果的限伤上限。',
        '· 想玩金蛋、太阳神这种怕秒的，优先满 5 层。'
      ]},
      { name: '经济核心　15000（限 1 次）', desc: [
        '· 回合积分奖励翻倍。',
        '· 同时把等额积分加到阳光里，等于积分和阳光双收。',
        '· 早买回本，第 3 回合买 10 回合就能赚 3500 以上。'
      ]},
      { name: '破冰者　8000（限 2 层）', desc: [
        '· 定身时间 4 秒 → 6 秒。',
        '· 每层冰冻阈值 -100；满 2 层所有阈值锁死在 80。',
        '· 满 2 层后基本一发冰弹就冻住，配合绝对零度极其暴力。'
      ]},
      { name: '爆裂弹头　12000（限 1 次）', desc: [
        '· 所有爆炸半径 ×1.5（普通 35 → 52，大弹 70 → 105）。',
        '· 溅射不再衰减，边缘和中心同伤害。'
      ]},
      { name: '基因重组　10000（限 2 层）', desc: [
        '· 每层出手间隔 ÷1.15，伤害 ×1.2。',
        '· 两层合计间隔 ÷1.32、伤害 ×1.44，是收益最直观的通用词条。'
      ]},
      { name: '死神之镰　50000（限 1 次）', desc: [
        '· 任何僵尸本体血量掉到 10% 以下直接斩杀。',
        '· 黑将军免疫，对其他所有怪包括巨人都生效。',
        '· 配合高攻速植物，能把残血巨人群一次性清掉。'
      ]},
      { name: '积分暴涨　2000（前 5 轮随机 10% 刷出）', desc: [
        '· 每回合积分 +500%，在第 10 轮之后每轮 -10%，最低保底每轮 100。',
        '· 弹出位置在结算面板最上方，看到就买，2000 分两回合就回本。',
        '· 和经济核心一起买，收益是叠乘的。'
      ]}
    ]
  },

  {
    cat: '六、专属词条',
    items: [
      { name: '机枪本色　500（10 层）', desc: [
        '· 任意超级机枪可用，每层大招概率 +5%，满 10 层共 +50%。',
        '· 最便宜的成长型词条，前期有多少买多少。'
      ]},
      { name: '气温骤降　500（10 层）', desc: [
        '· 寒冰超级专属，每层冰冻阈值 -15，满 10 层 -150。',
        '· 配合破冰者，阈值能被压到很低。'
      ]},
      { name: '绝对零度　20000', desc: [
        '· 冻结中的怪受到冰系伤害 ×16（原本 ×4）。',
        '· 每偶数次冰冻会在原地引爆，半径 100 内 5000 × 冰力量的真实伤害。',
        '· 寒冰流的核心，没有它冰系只是控制，有了它就是输出。'
      ]},
      { name: '爆炸轰鸣　15000（4 层）', desc: [
        '· 毁灭超级专属，每层让大弹间隔 -2。',
        '· 满 4 层后每 1 发都是大弹，配合大招直接满屏。'
      ]},
      { name: '力大砖飞　30000', desc: [
        '· 樱桃系爆炸伤害 ×4，名字取自力大飞砖。',
        '· 樱桃超级 + 这个 + 基因重组，是纯爆发流派。'
      ]},
      { name: '大哥荣耀　25000', desc: [
        '· 超级机枪射手、赤焰超级可用。',
        '· 大招概率 ×3 再额外 +23%，伤害全部 ×3。',
        '· 是目前最强的单体强化词条，攒够 25000 第一件就买它。'
      ]},
      { name: '人造太阳　15000', desc: [
        '· 太阳/月亮召唤需求 30 发 → 15 发。',
        '· 太阳伤害 ×4，月亮回血 ×3。',
        '· 太阳流必买，等于把召唤频率和伤害同时翻倍。'
      ]},
      { name: '金光闪闪　20000', desc: [
        '· 太阳伤害 ×2，月亮回血 ×2。',
        '· 和人造太阳一起买，太阳伤害是 ×8 的关系。'
      ]},
      { name: '玉米·无尽贪婪　15000', desc: [
        '· 黑洞转化率 ×1.2，被吸进去的僵尸更容易变成友军。'
      ]},
      { name: '玉米·万劫不复　15000', desc: [
        '· 黑洞持续时间 +50%、半径更大、拉扯更强。',
        '· 减速上限从 0.8 → 0.9，几乎按死。'
      ]},
      { name: '金蛋·无尽贪婪　15000', desc: [
        '· 开洞状态期间再减伤 33%。',
        '· 黑洞坍缩后按造成伤害的 50% 回盾，上限 50000。'
      ]},
      { name: '金蛋·万劫不复　15000', desc: [
        '· 护盾效率 ×1.25，黑洞半径和每秒成长更快、持续缩短到 3.4 秒。',
        '· 变成爆发型的金蛋，适合打首领。'
      ]}
    ]
  },

  {
    cat: '七、僵尸图鉴',
    items: [
      { name: '高坚果僵尸', desc: ['· 10000 血 / 啃 200 / 无壳 / 移速 1 倍。', '· 最基础的杂兵，前几回合主力。'] },
      { name: '铁桶高坚果', desc: ['· 16000 血 / 铁桶壳 6000 / 啃 200。', '· 破甲穿击对它收益最高，壳独立结算。'] },
      { name: '黑橄榄僵尸', desc: ['· 15000 血 / 蓝壳 4000 / 啃 300 / 移速 1.5 倍。', '· 跑得快，容易贴脸，优先冻住。'] },
      { name: '黑橄榄高坚果', desc: ['· 20000 血 / 蓝壳 4000 + 铁桶 6000 / 啃 300 / 移速 1.5 倍。', '· 双层壳，先蓝后铁，打壳阶段很耗时间。'] },
      { name: '铁桶黑橄榄高坚果', desc: ['· 26000 血 / 蓝壳 6000 + 铁桶 8000 / 啃 300 / 移速 1.5 倍。', '· 黑将军转化的就是这一种，所以黑将军越打越多。'] },
      { name: '自爆小丑僵尸', desc: ['· 5000 血 / 啃 100 / 移速 2 倍。', '· 贴身 3 秒后自爆，半径 150 内植物直接秒杀。', '· 必须远处点掉，别让坚果硬顶。'] },
      { name: '白眼巨人', desc: ['· 30000 血 / 啃 1800 / 半血觉醒：扔出 1 只小鬼。'] },
      { name: '蓝眼巨人', desc: ['· 38000 血 / 啃 1800 / 半血觉醒：速度 ×1.8，直接冲脸。'] },
      { name: '黄眼巨人', desc: ['· 45000 血 / 啃 1800 / 半血觉醒：一次扔出 5 只小鬼，最烦的一只。'] },
      { name: '绿眼巨人', desc: ['· 52000 血 / 啃 1800 / 半血觉醒：召唤 3 只铁桶高坚果。'] },
      { name: '红眼巨人', desc: ['· 60000 血 / 啃 1800 / 自带 10% 减伤 / 半血觉醒：免疫红温。', '· 赤焰流打它要小心，红温增伤直接失效。'] },
      { name: '黑将军（首领）', desc: [
        '· 96000 血 / 啃 200 / 移速 1.5 倍 / 体积 2 倍。',
        '· 每 3 秒：移速 +0.3，啃咬 ×2（上限 12800）。',
        '· 对非防御植物一口秒杀，并转化成满血的黑橄榄高坚果。',
        '· 对防御植物按 12800/秒 啃，非常快。',
        '· 光环：在场时其他僵尸各获得 400 护甲。',
        '· 免疫死神之镰斩杀，冰冻叠值只吃 50%，坍缩黑洞的灰烬斩杀对它无效。'
      ]},
      { name: '魅惑僵尸', desc: ['· 我方单位，240 血 / 啃 50，由魅惑机枪 5% 概率召唤。', '· 会主动攻击敌方僵尸，不吃敌方护甲。'] }
    ]
  },

  {
    cat: '八、状态与机制',
    items: [
      { name: '红温', desc: [
        '· 赤焰系命中后挂上，永久存在，只有被冰弹命中才会清除。',
        '· 红温怪受到的一切伤害 ×1.6（真伤也吃）。',
        '· 红温怪死亡时对半径 50 内其他僵尸造成 2000 伤害，被炸到的怪若已红温则吃 3200。',
        '· 红温穿透：红温弹撞到已红温的怪，最多穿 2 个，一颗弹全程只结算一次伤害。'
      ]},
      { name: '冰冻', desc: [
        '· 每发冰弹 +20 冰冻值，黑将军只吃 50%。',
        '· 五档阈值：120 / 250 / 500 / 1000 / 2000，气温骤降每层 -15，破冰者每层 -100。',
        '· 满 2 层破冰者后全部阈值锁 80，基本一发一冻。',
        '· 定身 4 秒（破冰者 6 秒），冻结中不移动不啃咬。',
        '· 冻结中受到冰系伤害 ×4，绝对零度 ×16。'
      ]},
      { name: '火焰标记', desc: [
        '· 火焰弹命中挂 1 秒标记，并溅射最近 5 只敌人。',
        '· 命中会清掉冰冻，冰火不能共存。'
      ]},
      { name: '蒜毒与毒瘴', desc: [
        '· 每发毒弹叠 1 层蒜毒并生成毒瘴。',
        '· 毒瘴每 250ms 结算：20 × 层数 × (1 + 0.6 × 毒力量层)。',
        '· 圈内有僵尸时半径持续扩大，没有时慢慢衰减。',
        '· 全场最多 2 个，半径上限 300，层数上限 60。'
      ]},
      { name: '黑洞', desc: [
        '· 来源：玉米 25% 概率、金蛋每 5 秒周期开洞。',
        '· 吸怪、吸收子弹，把僵尸往里拉并减速。',
        '· 坍缩伤害 = (500 + 吸收子弹总伤 ×0.7) × (1 + 每秒成长加成)。',
        '· 灰烬值 = 吸收总伤 ×0.1 + 1800；本体血量低于灰烬值直接斩杀（黑将军除外）。',
        '· 普通模式灰烬可以无视护甲直接打本体。'
      ]},
      { name: '护甲与限伤', desc: [
        '· 铁桶、黑橄榄壳是独立血层，先打壳再打本体。',
        '· 破甲穿击按比例放大伤害（最高 +30%），不直接跳过壳。',
        '· 坚果类限伤：单次最多吃 1000（黑将军啃防御植物是例外，按 12800/秒）。',
        '· 真伤（trueDmg）直接打本体，无视壳和光环护甲。'
      ]},
      { name: '暴击与斩杀', desc: [
        '· 致命一击：每发 20% 概率 ×2。',
        '· 死神之镰：血量 ≤10% 直接斩，黑将军免疫。',
        '· 黑洞灰烬斩杀：血量 ≤灰烬值直接斩，黑将军免疫。'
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
  if (!tabs || !body){ alert('图鉴容器不存在，检查 index.html 是否加了 codexScreen'); return; }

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
  paused = false;
  lastTime = performance.now();
}
function fmt(n){
  if (n >= 1e8) return (n/1e8).toFixed(2) + '亿';
  if (n >= 1e4) return (n/1e4).toFixed(2) + '万';
return Math.floor(n).toString();
}

/* ==================== 植物模板 ==================== */
const PLANT_TEMPLATES = {
  destroyer:      { name:'毁灭机枪', color:'#5a2a8a', glow:'#c080ff', hp:300,  groupTime:2000, count:4, damage:400, hasBigShot:true, r:PLANT_R },
  cherry:         { name:'樱桃机枪', color:'#a02020', glow:'#ff6060', hp:300,  groupTime:2000, count:4, damage:600, aoe:true, r:PLANT_R },
  super:          { name:'超级机枪射手', color:'#2a6a2a', glow:'#80ff80', hp:300, groupTime:2000, count:6, damage:80, hasUlt:true, r:PLANT_R },
  obsidian:       { name:'黑曜石坚果', color:'#333333', glow:'#888888', hp:24000, groupTime:0, count:0, damage:0, isDefense:true, limitDmg:1000, regen:1500, r:DEF_R },
  charm:          { name:'魅惑机枪', color:'#d050a0', glow:'#ff90d0', hp:300, groupTime:1500, count:4, damage:80, hasCharm:true, r:PLANT_R },
  fire:           { name:'火焰机枪', color:'#d06020', glow:'#ffa060', hp:300, groupTime:1500, count:4, damage:120, hasFire:true, r:PLANT_R },
  ice:            { name:'寒冰机枪', color:'#2060d0', glow:'#60a0ff', hp:300, groupTime:1500, count:4, damage:80, hasIce:true, r:PLANT_R },
ice_super:      { name:'寒冰超级机枪射手', color:'#2060d0', glow:'#60a0ff', hp:300, groupTime:2000, count:6, damage:160, hasUlt:true, hasIce:true, r:PLANT_R },
  cherry_super:   { name:'樱桃超级机枪射手', color:'#a02020', glow:'#ff6060', hp:300, groupTime:2000, count:6, damage:600, aoe:true, hasUlt:true, r:PLANT_R },
  destroyer_super:{ name:'毁灭超级机枪射手', color:'#5a2a8a', glow:'#c080ff', hp:300, groupTime:2000, count:6, damage:400, hasUlt:true, hasBigShot:true, r:PLANT_R },
  blaze:          { name:'赤焰机枪', color:'#ff4500', glow:'#ffaa00', hp:300, groupTime:2000, count:4, damage:250, hasBlaze:true, r:PLANT_R },
  blaze_super:    { name:'赤焰超级机枪射手', color:'#ff4500', glow:'#ffaa00', hp:300, groupTime:2000, count:6, damage:400, hasUlt:true, hasBlaze:true, r:PLANT_R },
  sun_god:        { name:'太阳神', color:'#ffaa00', glow:'#ffdd44', hp:300, groupTime:2000, count:5, damage:300, sunGod:true, r:PLANT_R },
  moon_god:       { name:'月亮神', color:'#60a0ff', glow:'#a0c0ff', hp:300, groupTime:2000, count:5, damage:150, moonGod:true, r:PLANT_R },
  corn:           { name:'坍缩玉米投手', color:'#e0c020', glow:'#ffff60', hp:300, groupTime:2500, count:1, damage:200, corn:true, r:PLANT_R },
yaochen:        { name:'曜辰坚果', color:'#404060', glow:'#8080ff', hp:20000, groupTime:0, count:0, damage:0, isDefense:true, limitDmg:1000, noCrush:true, yaochen:true, r:DEF_R },
  spike:          { name:'玄钢地刺', color:'#606060', glow:'#a0a0a0', hp:8000, groupTime:500, count:2, damage:600, noBlock:true, noCrush:true, spike:true, r:PLANT_R },
  steel_nut:      { name:'玄钢坚果', color:'#505050', glow:'#a0a0a0', hp:16000, groupTime:0, count:0, damage:0, isDefense:true, limitDmg:1000, regen:1500, thorn:true, r:DEF_R },
  poison:         { name:'毒机枪', color:'#408040', glow:'#80ff80', hp:300, groupTime:1500, count:4, damage:120, poison:true, r:PLANT_R },
  poison_super:   { name:'蒜毒超级机枪', color:'#40a040', glow:'#a0ffa0', hp:300, groupTime:2000, count:6, damage:180, hasUlt:true, poison:true, r:PLANT_R }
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
  black_general:  { name:'黑将军', color:'#111111', glow:'#f00', hp:96000, biteDmg:200, speedMult:1.5, r:ZOMBIE_R*2, leader:true, layers:[] },
  charmed:        { name:'魅惑僵尸', color:'#d050a0', glow:'#ff90d0', hp:240, biteDmg:50, isCharmed:true, r:22, layers:[] }
};

/* ==================== 全局状态 ==================== */
let plants = [], zombies = [], bullets = [], effects = [], blackholes = [], poisons = [];
let gameOver = false, lastTime = 0, round = 1;
/* 暂停（图鉴打开时） / 训练模式 / 是否有一局正在进行（决定退出时要不要问存档） */
let paused = false;
let trainingMode = false;
let runActive = false;
/* 训练模式统计：只算原始 DPS，不吃任何词条 */
let trainStats = { elapsed: 0, last: 0 };
let selectedRoles = [];
let buffs = {};
let pendingBuffs = [];
let damageStats = {}, totalDamage = 0;
let score = 2000, sun = 2000;
let isHardMode = false;
let godAvailable = false, hasGod = false, hasForce = false, hasZero = false;
let hasSunCreate = false, hasGold = false;
let shopBuffs = { pierce:0, crit:0, thorn:0, charge:0, hpUp:0, economy:0, iceBreak:0, explosive:0, gene:0, scythe:0 };
let boughtOnce = { crit:false, thorn:false, charge:false, economy:false, explosive:false, scythe:false };

/* 积分暴涨（前 5 轮随机出现，2000 积分购买）：0 = 没买；5 = 每轮多得 500% */
let scoreBoost = 0;

/* 商店专属词条（全部限买一次，全局共享） */
let spBuffs = {
  gunEssence: 0, coldSnap: 0, boomRoar: 0,
  humanSun: false, goldShine: false, absoluteZero: false,
  bruteForce: false, brotherGlory: false,
  cornGreed: false, cornRuin: false,
  yaoGreed: false, yaoRuin: false
};

/* 太阳 / 月亮：全场共享，各最多 1 个 */
let sunOrbLife = 0;
let moonOrbLife = 0;

function hasRole(k){ return selectedRoles.indexOf(k) >= 0; }
function hasAnySuper(){
  return ['super','ice_super','cherry_super','destroyer_super','poison_super','blaze_super']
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
  document.getElementById('roleSelect').style.display = 'block';
  document.getElementById('roleTitle').textContent = trainingMode ? '训练模式' : '植物方';
  const hard = document.getElementById('hardModeCheckbox').checked;
  document.getElementById('roleDesc').textContent = trainingMode
    ? '打木桩测原始 DPS：不选词条、不存档，最多 3 个植物'
    : (hard ? '困难模式最多选择 3 个植物' : '最多选择 2 个植物');
  document.getElementById('startBtn').style.display = 'none';
  selectedRoles = [];
  const box = document.getElementById('roleChoices');
  box.innerHTML = '';
  for (const k in PLANT_TEMPLATES){
const t = PLANT_TEMPLATES[k];
    const d = document.createElement('div');
    d.className = 'choice';
    d.id = 'role_' + k;
    d.innerHTML = '<h3>' + t.name + '</h3><span>' + t.hp + '血</span>';
    d.onclick = function(){ toggleRole(k, d); };
    box.appendChild(d);
  }
}
/* ==================== 选人流程（续） ==================== */
function toggleRole(k, d){
  const max = trainingMode ? 3 : (document.getElementById('hardModeCheckbox').checked ? 3 : 2);
  if (selectedRoles.includes(k)){
    selectedRoles = selectedRoles.filter(function(x){ return x !== k; });
    d.classList.remove('selected');
  } else {
    if (selectedRoles.length >= max) return;
    selectedRoles.push(k);
    d.classList.add('selected');
  }
  document.getElementById('startBtn').style.display = selectedRoles.length ? 'inline-block' : 'none';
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
  runActive = false;
  trainingMode = false;
  paused = false;
  gameOver = true;
  document.getElementById('settingsPanel').style.display = 'none';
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
function resetRunState(roles, hard){
  isHardMode = !!hard;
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
  shopBuffs = { pierce:0, crit:0, thorn:0, charge:0, hpUp:0, economy:0, iceBreak:0, explosive:0, gene:0, scythe:0 };
  boughtOnce = { crit:false, thorn:false, charge:false, economy:false, explosive:false, scythe:false };
  spBuffs = {
    gunEssence: 0, coldSnap: 0, boomRoar: 0,
    humanSun: false, goldShine: false, absoluteZero: false,
    bruteForce: false, brotherGlory: false,
    cornGreed: false, cornRuin: false,
    yaoGreed: false, yaoRuin: false
  };
  sunOrbLife = 0;
  moonOrbLife = 0;
  buffs = {};
  roles.forEach(function(r){ buffs[r] = { speed:0, power:0, hp:0, ult:0, boom:0, freezeLv:0 }; });
  pendingBuffs = [];
  damageStats = {};
  totalDamage = 0;
  trainStats = { elapsed:0, last:0 };
}

function startGame(roles){
  resetRunState(roles, document.getElementById('hardModeCheckbox').checked);
  trainingMode = false;
  document.getElementById('trainHud').style.display = 'none';
document.getElementById('startScreen').style.display = 'none';
  initRound();
  runActive = true;
  paused = false;
  lastTime = performance.now();
  requestAnimationFrame(loop);
}
/* ==================== 训练模式（木桩测原始 DPS） ==================== */
const TRAIN_HP = 1e9;        /* 木桩 10 亿血 */
const TRAIN_REGEN = 1e8;     /* 每秒回 1 亿 */

function startTraining(roles){
  resetRunState(roles, false);   /* 训练模式不吃任何词条，强化全 0 */
  trainingMode = true;
  document.getElementById('startScreen').style.display = 'none';
  initTraining();
  runActive = true;
  paused = false;
  lastTime = performance.now();
  requestAnimationFrame(loop);
}

function initTraining(){
  const a = arena();
  bullets = []; effects = []; blackholes = []; poisons = [];
  plants = []; zombies = [];
  damageStats = {}; totalDamage = 0;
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
    hd: isHardMode ? 1 : 0,
    ro: selectedRoles.slice(),
    bf: buffs,
    sb: shopBuffs,
    bo: boughtOnce,
    sp: spBuffs,
    bt: scoreBoost,
    ga: godAvailable ? 1 : 0,
    fl: [hasGod ? 1 : 0, hasForce ? 1 : 0, hasZero ? 1 : 0, hasSunCreate ? 1 : 0, hasGold ? 1 : 0],
    ob: [Math.round(sunOrbLife), Math.round(moonOrbLife)]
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
    hd: st.hd ? 1 : 0,
    ro: Array.isArray(st.ro) ? st.ro.filter(function(k){ return !!PLANT_TEMPLATES[k]; }) : [],
    bf: (st.bf && typeof st.bf === 'object') ? st.bf : {},
    sb: (st.sb && typeof st.sb === 'object') ? st.sb : {},
    bo: (st.bo && typeof st.bo === 'object') ? st.bo : {},
    sp: (st.sp && typeof st.sp === 'object') ? st.sp : {},
    bt: num(st.bt, 0),
    ga: st.ga ? 1 : 0,
    fl: Array.isArray(st.fl) ? st.fl : [0, 0, 0, 0, 0],
    ob: Array.isArray(st.ob) ? st.ob : [0, 0]
  };
  return out;
}

function applySaveState(st){
  if (!st || !Array.isArray(st.ro) || st.ro.length === 0){
    alert('存档码里没有可用的植物数据（可能不是本游戏的存档），已退回开始界面。');
    forceExitToMenu();
    return;
  }
  resetRunState(st.ro, !!st.hd);
  round = Math.max(1, st.r);
  score = st.sc;
  sun = st.su;
  scoreBoost = st.bt;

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

  /* 一次性机制标记 */
  godAvailable = !!st.ga;
  hasGod = !!st.fl[0];
  hasForce = !!st.fl[1];
  hasZero = !!st.fl[2];
  hasSunCreate = !!st.fl[3];
  hasGold = !!st.fl[4];
  sunOrbLife = Math.max(0, st.ob[0] || 0);
  moonOrbLife = Math.max(0, st.ob[1] || 0);

  document.getElementById('hardModeCheckbox').checked = isHardMode;
  document.getElementById('startScreen').style.display = 'none';
  document.getElementById('trainHud').style.display = 'none';
  trainingMode = false;

  /* 存档记录的是「阵容 + 强化 + 积分 + 阳光 + 回合」，导入后从该回合重新开打 */
  initRound();
  runActive = true;
  paused = false;
  lastTime = performance.now();
  requestAnimationFrame(loop);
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
  if (ok){ alert('已复制到剪贴板。'); return; }
  if (navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(ta.value).then(function(){
      alert('已复制到剪贴板。');
    }, function(){
      alert('手机不允许自动复制，请长按文本框全选后手动复制。');
    });
    return;
  }
  alert('手机不允许自动复制，请长按文本框全选后手动复制。');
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
  if (!raw || !raw.trim()){ alert('请先粘贴存档码。'); return; }
  const st = decodeSave(raw);
  if (!st){
    alert('存档码无效或复制不完整，请重新复制整串再试。');
    return;
  }
  closeImport();
  applySaveState(st);
}

function tryNextRound(){
  if (pendingBuffs.length === 0){
    alert('至少选择一个强化！');
    return;
  }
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

  /* 回合结算：经济核心翻倍 + 积分暴涨加成 */
  const baseReward = isHardMode ? 1000 : 500;
  let reward = baseReward;
  if (boughtOnce.economy) reward *= 2;
  if (scoreBoost > 0) reward += Math.max(100, Math.round(baseReward * scoreBoost));
  score += reward;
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
  const atkGap = t.groupTime / sM / Math.pow(1.15, gLv);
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

    /* 战术充能：开局 1.5 秒金身 */
    godShield: boughtOnce.charge ? 1500 : 0
  };
  if (obj.isYaochen) obj.brimMax = hpMax;
  return obj;
}
/* ==================== 僵尸对象 ==================== */
function makeZombieObj(key, x, y){
  const t = ZOMBIE_TEMPLATES[key];
  const grow = isHardMode ? (1 + 1.5 * (round - 1)) : (1 + 0.2 * (round - 1));
  const totalHp = Math.round(t.hp * grow);
  const layers = [];
  if (t.layers){
    t.layers.forEach(function(l){
layers.push({ name: l[0], color: l[1], hp: Math.round(l[2] * grow), max: Math.round(l[2] * grow) });
    });
  }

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
    biteDmg: t.biteDmg,
    isCharmed: !!t.isCharmed,
    speedMult: t.speedMult || 1,
    vx: -(ZOMBIE_SPEED * (t.speedMult || 1)),
    vy: 0,
    slowMult: 1,

    /* 状态 */
    dmgReduction: 0,
    leaderArmor: 0,
    freezeVal: 0,
    freezeTimer: 0,
    freezeCount: 0,
    slowTimer: 0,
    slowNotified: false,
    fireTimer: 0,
    blazeTimer: 0,
    blazeNotified: false,
    chained: false,
    bleeding: 0,
    bleedTick: 0,
    poisonStack: 0,
    poisonTick: 0,
    ashFreeze: 0,
    ashGrey: false,

    /* 特殊 */
    clownTimer: 0,
    giant: t.giant || null,
    giantDone: false,
    leader: !!t.leader,
    leaderTimer: 3000,
    spawnX: x
  };
return z;
}

/* ==================== 回合初始化 ==================== */
function initRound(){
  const a = arena();
  bullets = [];
  effects = [];
  blackholes = [];
  poisons = [];
  damageStats = {};
  totalDamage = 0;
  plants = [];
  zombies = [];
  gameOver = false;

  document.getElementById('result').style.display = 'none';
  document.getElementById('statsPopup').style.display = 'none';

  let defX = a.x + a.w * 0.20;
  let atkX = a.x + a.w * 0.08;

  selectedRoles.forEach(function(k){
    const t = PLANT_TEMPLATES[k];
    const p = makePlantObj(k, 0, a.y + a.h / 2);
    if (t.spike){
      p.x = Math.max(a.x + 40, defX + 40);
    } else if (t.isDefense){
      p.x = Math.max(a.x + 40, defX);
      defX += 62;
    } else {
      p.x = Math.max(a.x + 40, atkX);
      atkX -= 56;
    }
    p.baseY = p.y;
        plants.push(p);
    damageStats[p.name] = 0;

    /* 太阳神 / 月亮神：开局即有一个召唤物（全场共享） */
    if (p.isSunGod)  sunOrbLife  = 15000;
    if (p.isMoonGod) moonOrbLife = 15000;

  });

  /* 刷怪：3~10，同类最多 2 个 */
  const zCount = Math.min(10, Math.max(3, 3 + Math.floor(round / 2)));
  let pool = Object.keys(ZOMBIE_TEMPLATES).filter(function(k){
return k !== 'charmed' && k !== 'black_general';
  });
  if (round < 3){
    pool = pool.filter(function(k){ return k.indexOf('giant') !== 0; });
  }

  const cnt = {};
  const chosen = [];
  for (let i = 0; i < zCount; i++){
    let k = pool[Math.floor(Math.random() * pool.length)];
    let guard = 0;
    while ((cnt[k] || 0) >= 2 && guard < 80){
      k = pool[Math.floor(Math.random() * pool.length)];
      guard++;
    }
    cnt[k] = (cnt[k] || 0) + 1;
    chosen.push(k);
  }

  chosen.forEach(function(k, i){
    const span = Math.min(85, (a.h - 160) / Math.max(1, chosen.length));
    const py = a.y + a.h / 2 + (i - (chosen.length - 1) / 2) * span;
    zombies.push(makeZombieObj(k, a.x + a.w - 45, py));
  });

  /* 黑将军：10 的倍数回合额外登场，不占名额 */
  if (round % 10 === 0){
    zombies.push(makeZombieObj('black_general', a.x + a.w - 85, a.y + a.h / 2));
  }

  applyAuras();
}

function applyAuras(){
  const leaderAlive = zombies.some(function(z){ return z.leader && !z.dead; });
  for (let i = 0; i < zombies.length; i++){
const z = zombies[i];
    z.leaderArmor = 0;
    z.dmgReduction = 0;
    if (z.giant === 'red') z.dmgReduction = 0.10;
    if (leaderAlive && !z.leader) z.leaderArmor = 400;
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

  let dmg = rawDmg;
  if (opt.crit) dmg *= 2;
  if (z.blazeTimer > 0) dmg *= 1.6;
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

  if (!isTrue){
    let left = dmg;
    if (isAsh && !isHardMode){
      /* 普通模式灰烬：无视护甲，直击本体 */
      left = 0;
    } else {
      /* 先扣壳层：蓝壳 → 铁桶 */
      for (let i = 0; i < z.layers.length && left > 0; i++){
        const L = z.layers[i];
        if (L.hp <= 0) continue;
        const use = Math.min(L.hp, left);
        L.hp -= use;
        left -= use;
      }
      /* 再扣将军光环护甲 */
      if (left > 0 && z.leaderArmor > 0){
        const use = Math.min(z.leaderArmor, left);
        z.leaderArmor -= use;
        left -= use;
      }
    }
    if (left > 0) z.hp -= Math.min(left, z.hp);
    if (isAsh && !isHardMode) z.hp -= Math.min(dmg, z.hp);
  } else {
    z.hp -= Math.min(dmg, z.hp);
  }

  /* 死神之镰：本体血量低于 10% 直接斩杀（黑将军免疫） */
  if (boughtOnce.scythe && !z.leader && z.hp > 0 && z.hp <= z.maxHp * 0.1){
    z.hp = 0;
    effects.push({ type:'text', x:z.x, y:z.y-40, text:'斩杀！', life:1000, maxLife:1000, color:'#ff00ff' });
  }

  if (damageStats[src] !== undefined){
    damageStats[src] += dmg;
    totalDamage += dmg;
}
  if (settings.showDmgText){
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
      effects.push({ type:'text', x:z.x, y:z.y-z.r-16, text:'木桩重置', life:1200, maxLife:1200, color:'#ffdd44' });
    } else {
      killZombie(z);
    }
  }

  if (z.isDummy){
    trainStats.last = dmg;
    if (damageStats[src] === undefined) totalDamage += dmg;
  }
  return dmg;
}

function killZombie(z){
  if (z.dead) return;
  z.dead = true;

  /* 红温连环尸爆：先挂红温，再 2000 伤害 */
  if (z.blazeTimer > 0){
    effects.push({ type:'circle', x:z.x, y:z.y, r:0, maxR:50, life:350, maxLife:350, color:'#ff6020' });
    const near = [];
    for (let i = 0; i < zombies.length; i++){
      const o = zombies[i];
      if (o.dead || o.isCharmed) continue;
      if (Math.hypot(o.x - z.x, o.y - z.y) < 50) near.push(o);
    }
    near.forEach(function(o){
      o.blazeTimer = 9999999;
      if (!o.blazeNotified){
        o.blazeNotified = true;
        effects.push({ type:'text', x:o.x, y:o.y-40, text:'红温', life:1000, maxLife:1000, color:'#ff4500' });
}
    });
    near.forEach(function(o){
      damageZombie(o, 2000 * (o.blazeTimer > 0 ? 1.6 : 1), o.x, o.y, '红温连环尸爆');
    });
  }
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
    crit: Math.random() < (p.critChance || 0),
    pierce: p.pierceAmt || 0,
    pierceLeft: (type === 'blaze') ? 2 : 0,
    pierceDone: false,
    pierced: []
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

    /* ---------- 回血 ---------- */
    if (p.regenBase > 0){
      p.regenTimer -= dt;
      if (p.regenTimer <= 0){
        p.regenTimer = 15000;
        let heal = p.regenBase;
        if (p.key === 'obsidian') heal = 1500 + p.maxHp * 0.1;
p.hp = Math.min(p.maxHp, p.hp + heal);
        effects.push({ type:'text', x:p.x, y:p.y-30, text:'+' + Math.floor(heal), life:1000, maxLife:1000, color:'#5cb85c' });
      }
    }

    /* ---------- 曜辰坚果 ---------- */
    if (p.isYaochen){
      if (p.reviveCd > 0) p.reviveCd -= dt;

      /* 开洞状态机：冷却 5 秒 → 生成黑洞 → 黑洞坍缩 → 再冷却 5 秒 */
      if (p.holeState === 'cooling'){
        p.holeTimer -= dt;
        if (p.holeTimer <= 0){
          const bh = {
            x: p.x + 95,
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

      /* 濒死回溯：回半血 + 1 倍盾，CD 10 秒，冷却期 33% 减伤 */
if (p.hp <= 0 && p.reviveCd <= 0){
        p.hp = p.maxHp * 0.5;
        p.shield = p.maxHp;
        p.shieldCap = p.maxHp;
        p.reviveCd = 10000;
        effects.push({ type:'text', x:p.x, y:p.y-40, text:'回溯！', life:1200, maxLife:1200, color:'#8080ff' });
      }

      /* 坍缩：消耗 1/3 盾造成 3 倍伤害（每 2 秒一次） */
      if (p.shield > p.maxHp * 0.34){
        p.cornTimer = (p.cornTimer || 0) + dt;
        if (p.cornTimer >= 2000){
          p.cornTimer = 0;
          const use = p.shield / 3;
          p.shield -= use;
          const radius = 120;
          effects.push({ type:'circle', x:p.x, y:p.y, r:0, maxR:radius, life:400, maxLife:400, color:'#8080ff' });
          for (let i = 0; i < zombies.length; i++){
            const z = zombies[i];
            if (z.dead || z.isCharmed) continue;
            const d = Math.hypot(z.x - p.x, z.y - p.y);
            if (d < radius){
              const mult = z.biting ? 10 : 1;
              damageZombie(z, use * 3 * mult, z.x, z.y, p.name, { trueDmg: true });
}
          }
        }
      } else {
        p.cornTimer = 0;
      }

      /* 盾的回血上限浮动：血满时上限变 2 倍，超出部分每秒流失 10% */
      if (p.brimMax < p.maxHp * 2 && p.hp >= p.maxHp) p.brimMax = p.maxHp * 2;
      if (p.brimMax > p.maxHp){
        p.brimMax -= p.maxHp * 0.1 / 1000 * dt;
        if (p.brimMax < p.maxHp) p.brimMax = p.maxHp;
      }
      p.hp = Math.min(p.hp, p.brimMax);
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
          if (p.key.indexOf('super') >= 0 && hasGod) prob *= 3;
          if (p.key.indexOf('super') >= 0 && hasGod) prob += 0.23;
          if (p.hasUlt && Math.random() < prob) startUlt(p);

          /* 大弹判定 */
          let isBig = false;
          if (p.hasBigShot){
            if (p.key === 'destroyer_super'){
              const limit = Math.max(1, 8 - (p.boomBonus || 0) * 2);
              isBig = (p.shotCount % limit === 0);
            } else {
              isBig = (p.shotCount % 16 === 0);
            }
          }

          if (isBig){
            const mult = (p.key.indexOf('super') >= 0 && hasGod) ? 3 : 1;
            fireBullet(p, q.angle, 2500 * p.powerMult * mult, true, true, 'big');
            if (p.key !== 'destroyer_super'){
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
            if (p.isPoison) bt = 'poison';
            if (p.isSunGod) bt = 'sun';
            if (p.isMoonGod) bt = 'moon';
            if (p.isCorn) bt = 'corn';

            fireBullet(p, q.angle, q.damage, q.aoe, false, bt);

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
      const base = nearest ? Math.atan2(nearest.y - p.y, nearest.x - p.x) : 0;
      const mult = (p.key.indexOf('super') >= 0 && hasGod) ? 3 : 1;

      while (p.ultFireTimer >= ultGap){
        p.ultFireTimer -= ultGap;
        const spread = (Math.random() * 2 - 1) * (10 * Math.PI / 180);

        let bt = 'ult_normal';
        let dmg = 80;
        if (p.key === 'cherry_super'){ bt = 'cherry'; dmg = 600; }
        else if (p.key === 'ice_super'){ bt = 'ice'; dmg = 160; }
        else if (p.key === 'destroyer_super'){ bt = 'normal'; dmg = 400; }
        else if (p.key === 'poison_super'){ bt = 'poison'; dmg = 180; }
        else if (p.key === 'blaze_super'){ bt = 'blaze'; dmg = 400; }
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
function applyFreeze(z){
  z.freezeTimer = shopBuffs.iceBreak >= 1 ? 6000 : 4000;
  z.freezeVal = 0;
  z.freezeCount = (z.freezeCount || 0) + 1;
  effects.push({ type:'text', x:z.x, y:z.y-40, text:'冰冻！', life:1000, maxLife:1000, color:'#60a0ff' });

  if (hasZero && z.freezeCount % 2 === 0){
effects.push({ type:'circle', x:z.x, y:z.y, r:0, maxR:100, life:500, maxLife:500, color:'#60a0ff' });
    for (let i = 0; i < zombies.length; i++){
      const o = zombies[i];
      if (o.dead || o.isCharmed) continue;
      if (Math.hypot(o.x - z.x, o.y - z.y) < 100){
        damageZombie(o, 5000 * powerMult('ice_super'), o.x, o.y, '绝对零度', { trueDmg: true });
      }
    }
  }
}

function addFreezeValue(z, amount){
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

/* ==================== 子弹命中 ==================== */
function onBulletHit(b, z){
  if (!z || z.dead || z.isCharmed) return;

  let dmg = b.damage;
    const isIce = (b.type === 'ice' || b.type === 'ult_ice');

  /* ---- 寒冷：冻结中伤害 ×4，绝对零度 ×16 ---- */
  if (isIce){
    if (z.freezeTimer > 0){
      dmg *= spBuffs.absoluteZero ? 16 : 4;
    }

    if (z.blazeTimer > 0){ z.blazeTimer = 0; z.blazeNotified = false; }
    if (z.fireTimer > 0) z.fireTimer = 0;
    addFreezeValue(z, 20);
    z.slowTimer = 5000;
    if (!z.slowNotified){
      z.slowNotified = true;
      effects.push({ type:'text', x:z.x, y:z.y-40, text:'进入减速', life:1000, maxLife:1000, color:'#60a0ff' });
    }
  }

  /* ---- 火焰：挂标记 ---- */
  if (b.type === 'fire' || b.type === 'ult_fire'){
    if (z.freezeTimer > 0){ z.freezeTimer = 0; z.freezeVal = 0; }
    z.fireTimer = 1000;
  }

  /* ---- 赤焰：红温 ---- */
  if (b.type === 'blaze'){
    z.blazeTimer = 9999999;
    if (!z.blazeNotified){
      z.blazeNotified = true;
      effects.push({ type:'text', x:z.x, y:z.y-40, text:'红温', life:1000, maxLife:1000, color:'#ff4500' });
}
  }

  /* ---- 火焰溅射（只挂标记） ---- */
  if (b.type === 'fire' || b.type === 'ult_fire'){
    const others = zombies.filter(function(o){
      return !o.dead && !o.isCharmed && o !== z;
    }).sort(function(a, c){
      return Math.hypot(a.x - z.x, a.y - z.y) - Math.hypot(c.x - z.x, c.y - z.y);
    }).slice(0, 5);

    const splash = [35, 30, 25, 20, 15];
    others.forEach(function(o, idx){
      if (splash[idx] > 0){
        damageZombie(o, splash[idx] * (b.damage / 40), o.x, o.y, b.sourceName);
      }
    });
  }

  /* ---- 魅惑：5% 召唤 ---- */
  if (b.type === 'charm' || b.type === 'ult_charm'){
    if (Math.random() < 0.05){
      const cz = makeZombieObj('charmed', z.x + (Math.random() - 0.5) * 30, z.y + (Math.random() - 0.5) * 30);
      cz.maxHp *= (1 + 0.05 * (round - 1));
      cz.hp = cz.maxHp;
      cz.biteDmg = 50 * (1 + 0.1 * (round - 1));
      zombies.push(cz);
    }
  }

  /* ---- 毒系：叠蒜毒 + 生瘴 ---- */
  if (b.type === 'poison'){
    z.poisonStack = (z.poisonStack || 0) + 1;
spawnPoisonCloud(z, b.sourceName);
  }

  /* ---- 玉米：75% 黄油 / 25% 黑洞 ---- */
  if (b.type === 'corn'){
    if (Math.random() < 0.75){
      if (!z.giant && !z.leader && !z.layers.length){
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

  /* ---- 太阳神：阳光溢出转伤害 ---- */
  if (b.type === 'sun' && sun > SUN_CAP){
    const ded = Math.min(sun - SUN_CAP, 1000);
    sun -= ded;
    dmg += ded * 10;
  }

  /* ---- 黑将军禁疗：治疗转反伤（这里体现为回复无效，见 loop） ---- */
  damageZombie(z, dmg, b.x, b.y, b.sourceName, { crit: b.crit, pierceArmor: b.pierce });

  /* ---- AOE ---- */
  if (b.aoe || b.big || b.type === 'cherry'){
    const radius = (b.big ? 70 : 35) * (boughtOnce.explosive ? 1.5 : 1);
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

        damageZombie(o, sd, o.x, o.y, b.sourceName);
        if (isIce) addFreezeValue(o, 20);
      }
    }
  }
}

/* ==================== 毒瘴 ==================== */
function spawnPoisonCloud(z, src){
  const stack = z.poisonStack || 1;

  if (poisons.length >= 2){
    /* 已有两个：只叠加最近的层数 */
    let best = null, bd = Infinity;
    for (let i = 0; i < poisons.length; i++){
      const c = poisons[i];
      const d = Math.hypot(c.x - z.x, c.y - z.y);
      if (d < bd){ bd = d; best = c; }
    }
    if (best){
      best.stacks = Math.min(60, best.stacks + 5);
      best.r = Math.min(300, best.r + 20);
}
    return;
  }

  const near = poisons.find(function(c){ return Math.hypot(c.x - z.x, c.y - z.y) < 120; });
  if (near){
    near.stacks = Math.min(60, near.stacks + 5);
    near.r = Math.min(300, near.r + 20);
    return;
  }

  poisons.push({
    x: z.x,
    y: z.y,
    r: 100,
    stacks: Math.min(60, 5 + stack),
    tick: 0,
    src: src || '毒瘴'
  });
}

function updatePoisons(dt){
  for (let i = 0; i < poisons.length; i++){
    const c = poisons[i];
    c.tick += dt;

    /* 有僵尸则扩大，无僵尸缓慢衰减 */
    let hasZ = false;
    for (let j = 0; j < zombies.length; j++){
      const z = zombies[j];
      if (z.dead || z.isCharmed) continue;
      if (Math.hypot(z.x - c.x, z.y - c.y) < c.r){
        hasZ = true;
        break;
      }
    }
    if (hasZ){
      c.r = Math.min(300, c.r + 30 * dt / 1000);
    } else {
      c.stacks = Math.min(60, c.stacks + 5 * dt / 1000);
      c.r = Math.min(300, c.r + 20 * dt / 1000);
    }

    if (c.tick >= 250){
      c.tick = 0;
      const poisonPower = 1 + 0.6 * getBuff('poison', 'power');
const cloudDmg = 20 * c.stacks * poisonPower;
      for (let j = 0; j < zombies.length; j++){
        const z = zombies[j];
        if (z.dead || z.isCharmed) continue;
        if (Math.hypot(z.x - c.x, z.y - c.y) < c.r){
          damageZombie(z, cloudDmg, z.x, z.y, '毒瘴');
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

    /* 吸子弹 */
    for (let bi = 0; bi < bullets.length; bi++){
      const b = bullets[bi];
      if (b.dead) continue;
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
    }


    /* 坍缩 */
    if (bh.life <= 0){
      const isBig = (bh.r >= bh.baseR * 7);
      const radius = isBig ? Math.max(W, H) : bh.r + 30;

      effects.push({ type:'circle', x:bh.x, y:bh.y, r:0, maxR:radius, life:600, maxLife:600, color:'#000' });

      /* 坍缩伤害 = 500 + 吸弹总伤 ×70%，再吃每秒加成 */
      const baseDmg = (500 + bh.absorbedDmg * 0.7) * (1 + (bh.ageBonus || 0));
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

      /* 通知曜辰坚果：黑洞已坍缩，重新进入 5 秒冷却 */
            if (bh.fromYaochen && bh.owner){
        bh.owner.holeState = 'cooling';
        bh.owner.holeTimer = 5000;

        /* 金蛋·无尽贪婪：按造成伤害 50% 回盾（上限 50000） */
        if (spBuffs.yaoGreed){
          const add = Math.min(50000, Math.round((bh.totalDealt || 0) * 0.5));
          if (add > 0){
            bh.owner.shield = Math.min(50000, (bh.owner.shield || 0) + add);
            effects.push({ type:'text', x:bh.owner.x, y:bh.owner.y-40,
              text:'回盾 +' + add, life:1200, maxLife:1200, color:'#8080ff' });
          }
        }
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
      z.hp = Math.min(z.maxHp, z.hp + z.regenPerSec * dt / 1000);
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

    /* ---- 黑将军：每 3 秒移速+0.3、攻击翻倍封顶 12800 ---- */
    if (z.leader){
      z.leaderTimer -= dt;
      if (z.leaderTimer <= 0){
        z.leaderTimer = 3000;
        z.speedMult += 0.3;
        z.biteDmg = Math.min(12800, z.biteDmg * 2);
      }
    }

    /* ---- 巨人半血触发 ---- */
    if (z.giant && !z.giantDone && z.hp <= z.maxHp * 0.5){
      z.giantDone = true;
      triggerGiantHalf(z);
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
              applyDamageToPlant(p, 1000000, true);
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

      if (target.name){
        /* 是植物 */
        let finalDmg = dmg;
        if (target.isDefense && target.limitDmg > 0){
          finalDmg = Math.min(dmg, target.limitDmg * dt / BITE_INTERVAL + dmg * 0.15);
        }
        /* 黑将军：非防御植物一口秒杀并转化 */
        if (z.leader && !target.isDefense && !target.noCrush && target.limitDmg === 0){
convertPlantToZombie(target);
        } else if (z.leader && target.isDefense){
          applyDamageToPlant(target, 12800 * dt / BITE_INTERVAL, false);
          /* 荆棘护甲：反弹本次啃咬 50% 真实伤害 */
          if (boughtOnce.thorn) damageZombie(z, 12800 * dt / BITE_INTERVAL * 0.5, z.x, z.y, '荆棘护甲', { trueDmg: true });
        } else {
          applyDamageToPlant(target, finalDmg, false);
          /* 荆棘护甲：反弹本次啃咬 50% 真实伤害 */
          if (boughtOnce.thorn && finalDmg > 0) damageZombie(z, finalDmg * 0.5, z.x, z.y, '荆棘护甲', { trueDmg: true });
        }
      } else {
        /* 是僵尸（互殴） */
        if (z.leader){
          if (!target.limitDmg) damageZombie(target, z.biteDmg * dt / BITE_INTERVAL * 3, target.x, target.y, '黑将军');
          else damageZombie(target, z.biteDmg * dt / BITE_INTERVAL, target.x, target.y, '黑将军');
        } else {
          damageZombie(target, dmg, target.x, target.y, z.name);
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
        if (z.slowTimer > 0) spd *= 0.75;
        spd *= (z.slowMult || 1);
        z.vx = Math.cos(ang) * spd;
        z.vy = Math.sin(ang) * spd;
}
    }
  }
}

/* 巨人半血触发 */
function triggerGiantHalf(z){
  const kind = z.giant;
  effects.push({ type:'text', x:z.x, y:z.y-50, text:'觉醒！', life:1500, maxLife:1500, color:'#ffdd44' });

  if (kind === 'white'){
    /* 扔 1 只小鬼：直接召唤一个高坚果僵尸 */
    const g = makeZombieObj('wallnut', z.x - 60, z.y + (Math.random()-0.5)*80);
    zombies.push(g);
    effects.push({ type:'text', x:z.x, y:z.y-70, text:'扔出小鬼！', life:1200, maxLife:1200, color:'#fff' });
  } else if (kind === 'blue'){
    /* 极速 */
    z.speedMult *= 1.8;
    effects.push({ type:'text', x:z.x, y:z.y-70, text:'极速！', life:1200, maxLife:1200, color:'#60a0ff' });
  } else if (kind === 'yellow'){
    /* 扔 5 鬼 */
    for (let i = 0; i < 5; i++){
      const g = makeZombieObj('wallnut', z.x - 60 - Math.random()*60, z.y + (Math.random()-0.5)*160);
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
function applyDamageToPlant(p, dmg, isTrue){
  if (p.hp <= 0) return;
  if (p.godShield > 0) return;   /* 战术充能：开局 1.5 秒无敌金身 */
  if (p.ult) dmg *= 0.2;   /* 大招期间伤害减免 */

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
function loop(now){
  const rawDt = now - lastTime;
  lastTime = now;

  /* 暂停中（图鉴全屏打开）或已结束：只重绘，不推进逻辑 */
  if (gameOver || paused){ render(); requestAnimationFrame(loop); return; }

  const dt = Math.min(rawDt, 50);
  const a = arena();

  if (trainingMode) trainStats.elapsed += dt;

  applyAuras();

  hasGod       = spBuffs.brotherGlory;
  hasForce     = spBuffs.bruteForce;
  hasZero      = spBuffs.absoluteZero;
  hasSunCreate = spBuffs.humanSun;
  hasGold      = spBuffs.goldShine;

  if (buffs['ice_super']) buffs['ice_super'].freezeLv = spBuffs.coldSnap;
  if (buffs['destroyer_super']) buffs['destroyer_super'].boom = spBuffs.boomRoar;
  ['super','ice_super','cherry_super','destroyer_super','poison_super','blaze_super'].forEach(function(k){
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

  /* 机制 C：太阳在场每秒扣 250 阳光，最低锁 15000 */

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
      let heal = 100 * moonCount;
      if (hasGold) heal *= 2;
      if (hasSunCreate) heal *= 3;
      if (sunCount > 0) heal *= 2;

      for (let i = 0; i < plants.length; i++){
        const p = plants[i];
        if (p.hp <= 0) continue;
        let h = heal;
        if (p.hp < p.maxHp * 0.5) h *= 3;
        p.hp = Math.min(p.maxHp, p.hp + h);
      }
    }
  } else {
    timerMoon = 0;
  }

  /* ---------- 更新顺序 ---------- */
  updateZombies(dt);
  updatePlants(dt);
  updateBlackholes(dt);
  updatePoisons(dt);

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
        if (b.type === 'blaze' && z.blazeTimer > 0 && b.pierceLeft > 0){
          if (!b.pierceDone){        /* 一颗子弹穿透全程只出这一次伤害 */
            onBulletHit(b, z);
            b.pierceDone = true;
          }
          b.pierced.push(z);
          b.pierceLeft--;            /* 用掉一次穿透，子弹不消失，继续往前飞 */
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

  /* ---------- 特效更新 ---------- */
  for (let i = 0; i < effects.length; i++){
    const e = effects[i];
    e.life -= dt;
    if (e.type === 'circle') e.r = e.maxR * (1 - e.life / e.maxLife);
    if (e.type === 'floatText') e.y += e.vy * dt;
  }
  effects = effects.filter(function(e){ return e.life > 0; });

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
  if (!trainingMode){
    const allPlantsDead = plants.every(function(p){ return p.hp <= 0; });
    const allZombiesDead = zombies.filter(function(z){ return !z.isCharmed; })
                                   .every(function(z){ return z.dead; });
    if (allPlantsDead){
      endGame(false);
    } else if (allZombiesDead && zombies.filter(function(z){ return !z.isCharmed; }).length > 0){
      endGame(true);
    } else if (allZombiesDead && chosenEmptySafe()){
      endGame(true);
    }
  }

  /* 清掉已经死亡的僵尸，避免尸体一直堆在内存里、越玩越卡 */
  if (!gameOver) zombies = zombies.filter(function(z){ return !z.dead; });

  render();
  requestAnimationFrame(loop);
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
    if (score < 2000){ alert('积分不足！'); return; }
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
if (won){
    btn.style.display = 'none';
    buffContainer.style.display = 'block';

    /* 每 10 回合开商店 */
    if (round % 10 === 0){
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

  document.getElementById('result').style.display = 'block';
}
/* ==================== 强化面板 ==================== */
function buildBuffPanel(buffLayout, updateNextBtn){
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

    let selectedBtn = null;

    opts.forEach(function(opt){
      const b = document.createElement('button');
      b.textContent = names[opt];
      b.onclick = function(){
        pendingBuffs = pendingBuffs.filter(function(p){ return p.target !== rk; });
        if (selectedBtn === b){
          b.style.background = '#3a7bd5';
          b.style.color = '#fff';
          selectedBtn = null;
        } else {
          if (selectedBtn){
            selectedBtn.style.background = '#3a7bd5';
            selectedBtn.style.color = '#fff';
          }
          selectedBtn = b;
          b.style.background = '#f5c542';
          b.style.color = '#222';
          pendingBuffs.push({ type: opt, target: rk });
        }
        updateNextBtn();
      };
      col.appendChild(b);
    });

    buffLayout.appendChild(col);
  });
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
  { id:'scythe',    name:'死神之镰', cost:50000, limit:1 }
];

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

  /* 通用 10 件 */
  SHOP_ITEMS.forEach(function(item){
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

  /* 机枪本色 → 任何超级机枪 */
  if (hasAnySuper()){
    if (spBuffs.gunEssence >= 10) addBtn('机枪本色 10/10', null, true, null);
    else addBtn('机枪本色 ' + spBuffs.gunEssence + '/10 (500)', '#a050a0', false, function(){
      if (score < 500){ alert('积分不足！'); return; }
      score -= 500; spBuffs.gunEssence++; renderShop();
    });
  }

  /* 寒冰超级专属 */
  if (hasRole('ice_super')){
    if (spBuffs.coldSnap >= 10) addBtn('气温骤降 10/10', null, true, null);
    else addBtn('气温骤降 ' + spBuffs.coldSnap + '/10 (500)', '#2070c0', false, function(){
      if (score < 500){ alert('积分不足！'); return; }
      score -= 500; spBuffs.coldSnap++; renderShop();
    });

    if (spBuffs.absoluteZero) addBtn('绝对零度', null, true, null);
    else addBtn('绝对零度 (20000)', '#40a0e0', false, function(){
      if (score < 20000){ alert('积分不足！'); return; }
      score -= 20000; spBuffs.absoluteZero = true; renderShop();
    });
  }

  /* 爆炸轰鸣 → 毁灭超级 */
  if (hasRole('destroyer_super')){
    if (spBuffs.boomRoar >= 4) addBtn('爆炸轰鸣 4/4', null, true, null);
    else addBtn('爆炸轰鸣 ' + spBuffs.boomRoar + '/4 (15000)', '#7030a0', false, function(){
      if (score < 15000){ alert('积分不足！'); return; }
      score -= 15000; spBuffs.boomRoar++; renderShop();
    });
  }

  /* 力大砖飞 → 樱桃超级 */
  if (hasRole('cherry_super')){
    if (spBuffs.bruteForce) addBtn('力大砖飞', null, true, null);
    else addBtn('力大砖飞 (30000)', '#c03030', false, function(){
      if (score < 30000){ alert('积分不足！'); return; }
      score -= 30000; spBuffs.bruteForce = true; renderShop();
    });
  }

  /* 大哥荣耀 → 超级机枪射手 */
  if (hasRole('super') || hasRole('blaze_super')){
    if (spBuffs.brotherGlory) addBtn('大哥荣耀', null, true, null);
    else addBtn('大哥荣耀 (25000)', '#c08000', false, function(){
      if (score < 25000){ alert('积分不足！'); return; }
      score -= 25000; spBuffs.brotherGlory = true; renderShop();
    });
  }

  /* 太阳 / 月亮 */
  if (hasRole('sun_god') || hasRole('moon_god')){
    if (spBuffs.humanSun) addBtn('人造太阳', null, true, null);
    else addBtn('人造太阳 (15000)', '#c09020', false, function(){
      if (score < 15000){ alert('积分不足！'); return; }
      score -= 15000; spBuffs.humanSun = true; renderShop();
    });

    if (spBuffs.goldShine) addBtn('金光闪闪', null, true, null);
    else addBtn('金光闪闪 (20000)', '#c09020', false, function(){
      if (score < 20000){ alert('积分不足！'); return; }
      score -= 20000; spBuffs.goldShine = true; renderShop();
    });
  }

  /* 玉米 */
  if (hasRole('corn')){
    if (spBuffs.cornGreed) addBtn('玉米·无尽贪婪', null, true, null);
    else addBtn('玉米·无尽贪婪 (15000)', '#b08000', false, function(){
      if (score < 15000){ alert('积分不足！'); return; }
      score -= 15000; spBuffs.cornGreed = true; renderShop();
    });

    if (spBuffs.cornRuin) addBtn('玉米·万劫不复', null, true, null);
    else addBtn('玉米·万劫不复 (15000)', '#b08000', false, function(){
      if (score < 15000){ alert('积分不足！'); return; }
      score -= 15000; spBuffs.cornRuin = true; renderShop();
    });
  }

  /* 金蛋 */
  if (hasRole('yaochen')){
    if (spBuffs.yaoGreed) addBtn('金蛋·无尽贪婪', null, true, null);
    else addBtn('金蛋·无尽贪婪 (15000)', '#5050c0', false, function(){
      if (score < 15000){ alert('积分不足！'); return; }
      score -= 15000; spBuffs.yaoGreed = true; renderShop();
    });

    if (spBuffs.yaoRuin) addBtn('金蛋·万劫不复', null, true, null);
    else addBtn('金蛋·万劫不复 (15000)', '#5050c0', false, function(){
      if (score < 15000){ alert('积分不足！'); return; }
      score -= 15000; spBuffs.yaoRuin = true; renderShop();
    });
  }
}

function buyShopItem(id){
  const item = SHOP_ITEMS.find(function(x){ return x.id === id; });
  if (!item) return;
  const isOnce = (item.limit === 1);
  const lv = shopBuffs[id] || 0;
  if (isOnce && boughtOnce[id]) return;
  if (!isOnce && lv >= item.limit) return;
  if (score < item.cost){ alert('积分不足！'); return; }
  score -= item.cost;
  if (isOnce) boughtOnce[id] = true;
  else shopBuffs[id] = lv + 1;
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
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(c.stacks + '层', c.x, c.y + 4);
ctx.textAlign = 'left';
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


  /* ---- 特效 ---- */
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

  /* ---- 子弹 ---- */
  for (let i = 0; i < bullets.length; i++){
    const b = bullets[i];
    const r = b.big ? 14 : BULLET_R;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, Math.PI*2);
    if (b.type.indexOf('fire') >= 0) ctx.fillStyle = '#ff6020';
    else if (b.type.indexOf('ice') >= 0) ctx.fillStyle = '#60a0ff';
    else if (b.type.indexOf('charm') >= 0) ctx.fillStyle = '#ff90d0';
    else if (b.type.indexOf('blaze') >= 0) ctx.fillStyle = '#ff4500';
else if (b.type.indexOf('poison') >= 0) ctx.fillStyle = '#80ff80';
    else if (b.type === 'sun') ctx.fillStyle = '#ffdd44';
    else if (b.type === 'moon') ctx.fillStyle = '#a0c0ff';
    else if (b.type === 'corn') ctx.fillStyle = '#e0c020';
    else ctx.fillStyle = b.color;
    ctx.fill();
    ctx.strokeStyle = b.big ? '#ffdd44' : '#fff';
    ctx.lineWidth = b.big ? 3 : 1.2;
    ctx.stroke();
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
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.name.slice(0, 2), p.x, p.y + 4);
    ctx.textAlign = 'left';

    if (settings.showHpBar){
      drawHPBar(p.x, p.y - p.r - 12, 50, 5, p.hp / p.maxHp, '#5cb85c');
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
      if (!drawn && z.leaderArmor > 0){
        drawHPBar(z.x, z.y - z.r - 14, 80, 6, z.leaderArmor / 400, '#ff4444');
        drawn = true;
      }
      if (!drawn){
        drawHPBar(z.x, z.y - z.r - 14, 80, 6, z.hp / z.maxHp, '#d9534f');
      }
    }

    ctx.globalAlpha = 1;
  }

  /* ---- 顶部魅惑进度条 ---- */
  const charmedAlive = zombies.filter(function(z){ return !z.dead && z.isCharmed; });
  if (charmedAlive.length > 0){
    const totalMax = charmedAlive.reduce(function(s, z){ return s + z.maxHp; }, 0);
    const totalCur = charmedAlive.reduce(function(s, z){ return s + Math.max(0, z.hp); }, 0);
    const bw = 300, bh = 16, bx = W/2 - bw/2, by = 10;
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
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((life/1000).toFixed(1) + 's', cx, by + bh2 + 11);
    ctx.textAlign = 'left';
  }

  const iconBaseY = trainingMode ? H - 260 : H - 70;
  if (sunOrbLife > 0)  drawOrbIcon(W/2 - 70, iconBaseY, 22, true,  sunOrbLife);
  if (moonOrbLife > 0) drawOrbIcon(W/2 + 70, iconBaseY, 22, false, moonOrbLife);


  /* ---- 左侧面板（游玩数值，字号放大 50%：21 / 18 / 16） ---- */
  /* 面板从顶栏下方开始，避免大号按钮盖住数值 */
  const PANEL_TOP = 92;
  const px = PAD + 8, py = PANEL_TOP, pw = panelW();
  const fL = 21, fM = 18, fS = 16;
  const lhL = 28, lhM = 25, lhS = 22;

  /* 先把要画的行收集起来，再按行数算面板高度，字变大也不会溢出框外 */
  const lines = [];
  lines.push({ t: trainingMode ? '训练模式' : ('第 ' + round + ' 回合'), f:'bold ' + fL + 'px sans-serif', c:'#f5c542', h:lhL });
  if (trainingMode){
    lines.push({ t: '木桩 10 亿血', f:'bold ' + fM + 'px sans-serif', c:'#88ff88', h:lhM });
    lines.push({ t: '每秒回 1 亿', f: fS + 'px sans-serif', c:'#88ff88', h:lhS });
  } else {
    lines.push({ t: '积分: ' + score, f:'bold ' + fM + 'px sans-serif', c:'#88ff88', h:lhM });
    lines.push({ t: '阳光: ' + Math.floor(sun), f:'bold ' + fM + 'px sans-serif', c:'#88ff88', h:lhM });
  }

  for (let i = 0; i < plants.length; i++){
    const p = plants[i];
    if (p.hp <= 0) continue;
    lines.push({ t: p.name, f:'bold ' + fM + 'px sans-serif', c:p.glow, h:lhM });
    lines.push({ t: '血量: ' + Math.ceil(p.hp) + '/' + Math.ceil(p.maxHp), f: fS + 'px sans-serif', c:'#ccc', h:lhS });
    if (p.damage > 0){
      lines.push({ t: '伤害: ' + p.damage.toFixed(0), f: fS + 'px sans-serif', c:'#ccc', h:lhS });
      lines.push({ t: '攻速: ' + (p.groupTime/1000).toFixed(1) + '秒/组', f: fS + 'px sans-serif', c:'#ccc', h:lhS });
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

    lines.push({ t:'', f: fS + 'px sans-serif', c:'#000', h:10 });
  }

  let need = 16;
  for (let i = 0; i < lines.length; i++) need += lines[i].h;
  need += 12;
  const ph = Math.min(H - (PAD+8)*2, need);

  ctx.fillStyle = 'rgba(0,0,0,0.78)';
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 1;
  ctx.strokeRect(px, py, pw, ph);

  let ly = py + 14;
  for (let i = 0; i < lines.length; i++){
    const L = lines[i];
    ly += L.h;
    if (!L.t) continue;
    ctx.fillStyle = L.c;
    ctx.font = L.f;
    ctx.fillText(L.t, px + 10, ly);
  }

  /* ---- 右侧僵尸面板（字号放大 50%） ---- */
  const zw = panelW(), zx = W - PAD - 8 - zw, zy = PANEL_TOP;
  const visibleZ = zombies.filter(function(z){ return !z.dead && !z.isCharmed; });
  const zh = Math.max(120, 52 + visibleZ.length * 34);
  ctx.fillStyle = 'rgba(0,0,0,0.78)';
ctx.fillRect(zx, zy, zw, zh);
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 1;
  ctx.strokeRect(zx, zy, zw, zh);
  ctx.fillStyle = '#b090c0';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText('敌方僵尸', zx + 10, zy + 28);

  let zly = zy + 52;
  for (let i = 0; i < visibleZ.length; i++){
    const z = visibleZ[i];
    const total = z.hp + z.layers.reduce(function(s, L){ return s + L.hp; }, 0) + z.leaderArmor;
    ctx.fillStyle = z.isDummy ? '#ffdd88' : '#ccc';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(z.name, zx + 10, zly);
    zly += 24;
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#aaa';
    ctx.fillText(fmt(total), zx + 10, zly);
    zly += 22;
    if (z.freezeTimer > 0){
      ctx.fillStyle = '#60a0ff';
      ctx.fillText('冰冻中', zx + 10, zly);
      zly += 22;
    }
    zly += 6;
  }

  /* ---- 训练模式 HUD ---- */
  if (trainingMode) updateTrainHud();

  /* ---- 伤害统计 ---- */
  document.getElementById('statsList').innerHTML = Object.keys(damageStats).map(function(k){
    return '<div class="stat-row"><span>' + k + ':</span><span>' + fmt(damageStats[k]) + '</span></div>';
  }).join('');
  document.getElementById('statsTotal').innerHTML =
    '<span>总伤害:</span><span>' + fmt(totalDamage) + '</span>';
}

/* ---- 启动 ---- */
plants = [];
zombies = [];
initRound = initRound;
requestAnimationFrame(function(t){ lastTime = t; loop(t); });