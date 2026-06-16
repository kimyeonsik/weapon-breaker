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

const MAX_LEVEL = 20;
const BASE_SELL_PRICE = 1_000;
const STORAGE_LOG_LIMIT = 36;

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
    logs: [makeLog("neutral", "Weapon Breaker에 오신 걸 환영합니다. +20 전설 무기를 노려보세요.")],
  };
}

export function getSellPrice(level: number): number {
  if (level <= 0) return BASE_SELL_PRICE;
  return Math.round(BASE_SELL_PRICE * Math.pow(1.72, level) + Math.pow(level, 2.8) * 450);
}

export function getEnhanceCost(nextLevel: number): number {
  return Math.round(180 * Math.pow(1.58, nextLevel) + Math.pow(nextLevel, 2.35) * 90);
}

export function getEnhanceRule(nextLevel: number): EnhanceRule {
  const level = clamp(Math.floor(nextLevel), 1, MAX_LEVEL);
  const successRate = clamp(0.96 - Math.pow(level, 1.18) * 0.034, 0.035, 0.95);
  const destroyRate = level < 5 ? 0 : clamp((level - 4) * 0.026 + Math.max(0, level - 10) * 0.018, 0, 0.62);
  const keepRate = clamp(1 - successRate - destroyRate, 0, 0.95);

  return {
    level,
    cost: getEnhanceCost(level),
    successRate: roundRate(successRate),
    keepRate: roundRate(keepRate),
    destroyRate: roundRate(destroyRate),
    sellPrice: getSellPrice(level),
    protectionRequired: getProtectionRequired(level),
  };
}

export function getProtectionRequired(nextLevel: number): number {
  if (nextLevel < 6) return 0;
  if (nextLevel < 10) return 1;
  if (nextLevel < 13) return 2;
  if (nextLevel < 16) return 4;
  if (nextLevel < 19) return 7;
  return 10;
}

export function getWeaponRank(level: number): { name: string; className: string } {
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
    return withLog(state, "gold", "이미 최고 강화 +20입니다. 팔거나 랭킹에 자랑하세요.");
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

export function sellWeapon(input: GameState): GameResult {
  const state = cloneState(input);
  const level = state.weapon.level;
  const price = getSellPrice(level);
  state.gold += price;
  state.weapon.level = 0;
  state.stats.totalSold += 1;
  state.stats.lifetimeGoldEarned += price;
  return withLog(state, "gold", `+${level} 무기를 ${formatGold(price)}G에 판매했습니다.`);
}

export function buyStarterWeapon(input: GameState): GameResult {
  const state = cloneState(input);
  const price = BASE_SELL_PRICE;
  if (state.gold < price) {
    return withLog(state, "danger", "새 무기를 살 골드가 부족합니다. 광고 보상으로 재기하세요.");
  }
  state.gold -= price;
  state.weapon.level = 0;
  return withLog(state, "neutral", `새 녹슨 검을 ${formatGold(price)}G에 구매했습니다.`);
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
  return new Intl.NumberFormat("ko-KR").format(value);
}

export function rateLabel(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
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
  return Math.round(value * 1000) / 1000;
}
