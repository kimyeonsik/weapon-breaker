export type Weapon = {
  level: number;
};

export type Inventory = {
  protectionScrolls: number;
  luckyStones: number;
};

export type GameStats = {
  totalAttempts: number;
  totalDestroyed: number;
  totalSold: number;
  highestLevel: number;
  lifetimeGoldEarned: number;
};

export type GameLog = {
  id: string;
  text: string;
  tone: "success" | "danger" | "neutral" | "gold";
};

export type GameState = {
  gold: number;
  weapon: Weapon;
  inventory: Inventory;
  stats: GameStats;
  ad: {
    nextRewardAt: number;
  };
  logs: GameLog[];
};

export type EnhanceRule = {
  level: number;
  cost: number;
  successRate: number;
  keepRate: number;
  destroyRate: number;
  sellPrice: number;
  protectionRequired: number;
};

export type EnhanceOptions = {
  roll?: number;
  useProtection: boolean;
  useLuckyStone?: boolean;
};

export type GameResult = {
  state: GameState;
  message: string;
};

export type EnhanceManyOptions = {
  rolls?: number[];
  useProtection: boolean;
  useLuckyStone?: boolean;
};

export type EnhanceManyResult = GameResult & {
  attempts: number;
};

const MAX_LEVEL = 100;
const TARGET_RETURN = 1.006;
const STORAGE_LOG_LIMIT = 36;
const sellPriceMemo = new Map<number, number>([[0, 0]]);

export function createInitialState(): GameState {
  return {
    gold: 25_000,
    weapon: { level: 0 },
    inventory: {
      protectionScrolls: 2,
      luckyStones: 1,
    },
    stats: {
      totalAttempts: 0,
      totalDestroyed: 0,
      totalSold: 0,
      highestLevel: 0,
      lifetimeGoldEarned: 0,
    },
    ad: {
      nextRewardAt: 0,
    },
    logs: [makeLog("neutral", `Weapon Breaker에 오신 걸 환영합니다. +${MAX_LEVEL} 신화 무기를 노려보세요.`)],
  };
}

export function getMaxLevel(): number {
  return MAX_LEVEL;
}

export function getSellPrice(level: number): number {
  const normalizedLevel = clamp(Math.floor(level), 0, MAX_LEVEL);
  if (sellPriceMemo.has(normalizedLevel)) return sellPriceMemo.get(normalizedLevel)!;

  for (let current = 1; current <= normalizedLevel; current += 1) {
    if (sellPriceMemo.has(current)) continue;

    const previousSellPrice = getSellPrice(current - 1);
    const cost = getEnhanceCost(current);
    const rates = getRates(current);
    const fairPrice = (TARGET_RETURN * (previousSellPrice + cost) - rates.keepRate * previousSellPrice) / rates.successRate;
    const pricedForNoArbitrage = current === 1 ? Math.min(Math.floor(fairPrice), cost) : Math.floor(fairPrice);
    sellPriceMemo.set(current, Math.max(previousSellPrice + 1, pricedForNoArbitrage));
  }

  return sellPriceMemo.get(normalizedLevel)!;
}

export function getEnhanceCost(nextLevel: number): number {
  const level = clamp(Math.floor(nextLevel), 1, MAX_LEVEL);
  return Math.round(140 * Math.pow(1.42, level) + Math.pow(level, 2.15) * 45);
}

export function getEnhanceRule(nextLevel: number): EnhanceRule {
  const level = clamp(Math.floor(nextLevel), 1, MAX_LEVEL);
  const rates = getRates(level);

  return {
    level,
    cost: getEnhanceCost(level),
    successRate: rates.successRate,
    keepRate: rates.keepRate,
    destroyRate: rates.destroyRate,
    sellPrice: getSellPrice(level),
    protectionRequired: getProtectionRequired(level),
  };
}

export function getExpectedAttemptReturn(nextLevel: number): number {
  const level = clamp(Math.floor(nextLevel), 1, MAX_LEVEL);
  const rule = getEnhanceRule(level);
  const previousSellPrice = getSellPrice(level - 1);
  const expectedAfterAttempt = rule.successRate * rule.sellPrice + rule.keepRate * previousSellPrice;
  return expectedAfterAttempt / (previousSellPrice + rule.cost);
}

export function getProtectionRequired(nextLevel: number): number {
  if (nextLevel < 6) return 0;
  if (nextLevel < 10) return 1;
  if (nextLevel < 13) return 2;
  if (nextLevel < 16) return 4;
  if (nextLevel < 21) return 7;
  if (nextLevel < 31) return 12;
  if (nextLevel < 51) return 25;
  if (nextLevel < 76) return 60;
  return 120;
}

export function getWeaponRank(level: number): { name: string; className: string } {
  if (level >= 80) return { name: "우주", className: "text-cyan-100" };
  if (level >= 50) return { name: "신화", className: "text-fuchsia-100" };
  if (level >= 30) return { name: "초월", className: "text-violet-200" };
  if (level >= 15) return { name: "전설", className: "text-fuchsia-200" };
  if (level >= 10) return { name: "영웅", className: "text-amber-200" };
  if (level >= 7) return { name: "희귀", className: "text-sky-200" };
  if (level >= 4) return { name: "숙련", className: "text-emerald-200" };
  return { name: "녹슨", className: "text-zinc-200" };
}

export function simulateEnhance(input: GameState, options: EnhanceOptions): GameResult {
  const state = cloneState(input);
  const currentLevel = state.weapon.level;

  if (currentLevel >= MAX_LEVEL) {
    return withLog(state, "gold", `이미 최고 강화 +${MAX_LEVEL}입니다. 팔거나 랭킹에 자랑하세요.`);
  }

  const nextLevel = currentLevel + 1;
  const rule = getEnhanceRule(nextLevel);
  const luckyBonus = options.useLuckyStone && state.inventory.luckyStones > 0 ? 0.05 : 0;
  const successRate = clamp(rule.successRate + luckyBonus, 0, 0.98);
  const hasProtection = options.useProtection && rule.protectionRequired > 0 && state.inventory.protectionScrolls >= rule.protectionRequired;

  if (state.gold < rule.cost) {
    return withLog(state, "danger", `골드가 부족합니다. 제련 비용 ${formatGold(rule.cost)}G가 필요합니다.`);
  }

  state.gold -= rule.cost;
  state.stats.totalAttempts += 1;

  if (options.useLuckyStone && state.inventory.luckyStones > 0) {
    state.inventory.luckyStones -= 1;
  }

  if (hasProtection) {
    state.inventory.protectionScrolls -= rule.protectionRequired;
  }

  const roll = options.roll ?? Math.random();

  if (roll < successRate) {
    state.weapon.level = nextLevel;
    state.stats.highestLevel = Math.max(state.stats.highestLevel, nextLevel);
    return withLog(state, "success", `+${currentLevel} → +${nextLevel} 제련 성공! 판매가 ${formatGold(rule.sellPrice)}G`);
  }

  if (roll < successRate + rule.keepRate) {
    return withLog(state, "neutral", `+${currentLevel} 제련 실패. 무기는 그대로입니다.`);
  }

  if (hasProtection) {
    return withLog(state, "danger", `파괴될 뻔했지만 방지권 ${rule.protectionRequired}장이 막았습니다. +${currentLevel} 유지!`);
  }

  state.weapon.level = 0;
  state.stats.totalDestroyed += 1;
  return withLog(state, "danger", `+${currentLevel} 무기가 파괴되었습니다. 새 녹슨 검으로 다시 시작합니다.`);
}

export function simulateEnhanceMany(input: GameState, targetIncrease: number, options: EnhanceManyOptions): EnhanceManyResult {
  let state = cloneState(input);
  const startLevel = state.weapon.level;
  const targetLevel = Math.min(MAX_LEVEL, startLevel + Math.max(1, Math.floor(targetIncrease)));
  let attempts = 0;
  let lastMessage = "";

  while (state.weapon.level < targetLevel) {
    const before = state;
    const result = simulateEnhance(state, {
      roll: options.rolls?.[attempts],
      useProtection: options.useProtection,
      useLuckyStone: options.useLuckyStone,
    });

    state = result.state;
    lastMessage = result.message;

    if (state.stats.totalAttempts === before.stats.totalAttempts) break;

    attempts += 1;

    if (state.weapon.level === 0 && before.weapon.level > 0) break;
    if (state.gold < getEnhanceRule(Math.min(MAX_LEVEL, state.weapon.level + 1)).cost) break;
  }

  return {
    state,
    attempts,
    message: attempts > 0 ? `${attempts}회 연속 제련 완료. ${lastMessage}` : lastMessage || "연속 제련을 시작할 수 없습니다.",
  };
}

export function sellWeapon(input: GameState): GameResult {
  const state = cloneState(input);
  const level = state.weapon.level;
  const price = getSellPrice(level);

  if (level <= 0) {
    return withLog(state, "neutral", "+0 무기는 판매가가 없습니다. 먼저 제련에 도전하세요.");
  }

  state.gold += price;
  state.weapon.level = 0;
  state.stats.totalSold += 1;
  state.stats.lifetimeGoldEarned += price;
  return withLog(state, "gold", `+${level} 무기를 ${formatGold(price)}G에 판매했습니다.`);
}

export function buyStarterWeapon(input: GameState): GameResult {
  const state = cloneState(input);
  state.weapon.level = 0;
  return withLog(state, "neutral", "새 녹슨 검을 지급했습니다. 기본 무기는 무료지만 판매가도 없습니다.");
}

export function watchRewardedAd(input: GameState, now = Date.now()): GameResult {
  const state = cloneState(input);
  if (now < state.ad.nextRewardAt) {
    const seconds = Math.ceil((state.ad.nextRewardAt - now) / 1000);
    return withLog(state, "neutral", `광고 보상은 ${seconds}초 뒤에 다시 받을 수 있습니다.`);
  }

  state.inventory.protectionScrolls += 1;
  state.inventory.luckyStones += 1;
  state.gold += 2_000;
  state.ad.nextRewardAt = now + 60_000;

  return withLog(state, "gold", "광고 시청 완료! 파괴 방지권 +1, 행운석 +1, 2,000G 지급.");
}

export function getEconomyRows(): EnhanceRule[] {
  return Array.from({ length: MAX_LEVEL }, (_, index) => getEnhanceRule(index + 1));
}

export function formatGold(value: number): string {
  if (value >= 1_000_000_000_000_000_000) {
    return value.toExponential(2).replace("e+", " × 10^");
  }

  if (value >= 1_000_000_000_000) {
    return new Intl.NumberFormat("ko-KR", { notation: "compact", maximumFractionDigits: 2 }).format(value);
  }

  return new Intl.NumberFormat("ko-KR").format(value);
}

export function rateLabel(value: number): string {
  if (value < 0.001) return `${(value * 100).toFixed(4)}%`;
  return `${Math.round(value * 1000) / 10}%`;
}

function getRates(level: number): Pick<EnhanceRule, "successRate" | "keepRate" | "destroyRate"> {
  const successRate = Math.max(0.00025, 0.99 * Math.exp(-0.035 * Math.pow(level - 1, 1.32)));
  let destroyRate = Math.min(0.9, getBaseDestroyRate(level));

  if (successRate + destroyRate > 0.99) {
    destroyRate = 0.99 - successRate;
  }

  const keepRate = Math.max(0.01, 1 - successRate - destroyRate);

  return {
    successRate: roundRate(successRate),
    keepRate: roundRate(keepRate),
    destroyRate: roundRate(1 - roundRate(successRate) - roundRate(keepRate)),
  };
}

function getBaseDestroyRate(level: number): number {
  if (level <= 4) return 0;
  if (level <= 10) return (level - 4) * 0.018;
  if (level <= 20) return 0.12 + (level - 10) * 0.022;
  if (level <= 30) return 0.34 + (level - 20) * 0.018;
  return 0.52 + Math.min(0.38, (level - 30) * 0.008);
}

function withLog(state: GameState, tone: GameLog["tone"], message: string): GameResult {
  return {
    state: {
      ...state,
      logs: [makeLog(tone, message), ...state.logs].slice(0, STORAGE_LOG_LIMIT),
    },
    message,
  };
}

function makeLog(tone: GameLog["tone"], text: string): GameLog {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    tone,
    text,
  };
}

function cloneState(state: GameState): GameState {
  return typeof structuredClone === "function" ? structuredClone(state) : JSON.parse(JSON.stringify(state));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundRate(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
