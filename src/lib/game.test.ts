import * as assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  createInitialState,
  getEnhanceRule,
  getExpectedAttemptReturn,
  getMaxLevel,
  getSellPrice,
  getWeaponRank,
  simulateEnhance,
  simulateEnhanceMany,
  sellWeapon,
  watchRewardedAd,
} from "./game";

describe("Weapon Breaker game economy", () => {
  it("starts with enough gold to buy and enhance a basic weapon", () => {
    const state = createInitialState();

    assert.equal(state.gold, 25_000);
    assert.equal(state.weapon.level, 0);
    assert.equal(state.inventory.protectionScrolls, 2);
    assert.equal(state.stats.highestLevel, 0);
  });

  it("increases cost, sell price, and protection requirement as enhancement rises", () => {
    const low = getEnhanceRule(1);
    const mid = getEnhanceRule(8);
    const high = getEnhanceRule(14);

    assert.ok(mid.cost > low.cost);
    assert.ok(high.cost > mid.cost);
    assert.ok(getSellPrice(14) > getSellPrice(8));
    assert.ok(high.protectionRequired > mid.protectionRequired);
  });

  it("does not allow basic +0/+1 sell arbitrage", () => {
    const base = createInitialState();
    const soldBase = sellWeapon(base);

    assert.equal(soldBase.state.gold, base.gold);

    const success = simulateEnhance(base, { roll: 0.01, useProtection: false });
    const soldPlusOne = sellWeapon(success.state);

    assert.ok(soldPlusOne.state.gold <= base.gold, `+1 loop should not print gold: ${soldPlusOne.state.gold} > ${base.gold}`);
  });

  it("uses a more playable return curve after the anti-arbitrage first level", () => {
    assert.ok(getExpectedAttemptReturn(1) <= 0.99);

    for (let level = 2; level <= getMaxLevel(); level += 1) {
      const expectedReturn = getExpectedAttemptReturn(level);
      assert.ok(expectedReturn <= 1.011, `+${level} return too high: ${expectedReturn}`);
      assert.ok(expectedReturn >= 1.004, `+${level} return too low: ${expectedReturn}`);
    }
  });

  it("supports far more than 20 enhancement levels with extreme rewards", () => {
    assert.ok(getMaxLevel() >= 100);
    assert.ok(getSellPrice(80) > getSellPrice(20) * 10_000);
    assert.ok(getEnhanceRule(80).successRate < 0.001);
  });

  it("keeps early destruction gentler before high-risk levels", () => {
    assert.equal(getEnhanceRule(1).destroyRate, 0);
    assert.ok(getEnhanceRule(5).destroyRate <= 0.04);
    assert.ok(getEnhanceRule(10).destroyRate <= 0.14);
    assert.ok(getEnhanceRule(30).destroyRate >= 0.45);
  });

  it("keeps fail-stay probability lower so failure feels dangerous", () => {
    for (const level of [20, 40, 80]) {
      assert.ok(getEnhanceRule(level).keepRate <= 0.5, `+${level} keep is too high`);
    }
  });

  it("successful enhance spends gold and raises weapon level", () => {
    const result = simulateEnhance(createInitialState(), { roll: 0.01, useProtection: false });

    assert.equal(result.state.weapon.level, 1);
    assert.ok(result.state.gold < 25_000);
    assert.match(result.message, /성공/);
  });

  it("destroy roll breaks the weapon without protection", () => {
    const state = createInitialState();
    state.weapon.level = 9;
    state.gold = 1_000_000;

    const result = simulateEnhance(state, { roll: 0.999, useProtection: false });

    assert.equal(result.state.weapon.level, 0);
    assert.equal(result.state.stats.totalDestroyed, 1);
    assert.match(result.message, /파괴/);
  });

  it("protection scroll prevents destruction and consumes required scrolls", () => {
    const state = createInitialState();
    state.weapon.level = 9;
    state.gold = 1_000_000;
    state.inventory.protectionScrolls = getEnhanceRule(10).protectionRequired;

    const result = simulateEnhance(state, { roll: 0.999, useProtection: true });

    assert.equal(result.state.weapon.level, 9);
    assert.equal(result.state.stats.totalDestroyed, 0);
    assert.equal(result.state.inventory.protectionScrolls, 0);
    assert.match(result.message, /방지권/);
  });

  it("can run repeated enhancement attempts for +5 and +10 buttons", () => {
    const state = createInitialState();
    state.gold = 1_000_000;

    const plusFive = simulateEnhanceMany(state, 5, { rolls: [0.01, 0.01, 0.01, 0.01, 0.01], useProtection: false });
    assert.equal(plusFive.state.weapon.level, 5);
    assert.equal(plusFive.attempts, 5);

    const plusTen = simulateEnhanceMany(state, 10, { rolls: Array.from({ length: 10 }, () => 0.01), useProtection: false });
    assert.equal(plusTen.state.weapon.level, 10);
    assert.equal(plusTen.attempts, 10);
  });

  it("selling a weapon adds its sell price and resets the weapon", () => {
    const state = createInitialState();
    state.weapon.level = 7;
    const beforeGold = state.gold;

    const result = sellWeapon(state);

    assert.equal(result.state.weapon.level, 0);
    assert.equal(result.state.gold, beforeGold + getSellPrice(7));
    assert.match(result.message, /판매/);
  });

  it("rewarded ad grants items and tracks a cooldown timestamp", () => {
    const now = 1_800_000;
    const result = watchRewardedAd(createInitialState(), now);

    assert.equal(result.state.inventory.protectionScrolls, 3);
    assert.equal(result.state.ad.nextRewardAt, now + 60_000);
  });

  it("classifies high enhancement as rarer ranks", () => {
    assert.equal(getWeaponRank(0).name, "녹슨");
    assert.equal(getWeaponRank(10).name, "영웅");
    assert.equal(getWeaponRank(15).name, "전설");
  });
});
