"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  buyStarterWeapon,
  createInitialState,
  formatGold,
  GameLog,
  GameState,
  getEconomyRows,
  getEnhanceRule,
  getExpectedAttemptReturn,
  getMaxLevel,
  getSellPrice,
  getWeaponRank,
  rateLabel,
  sellWeapon,
  simulateEnhance,
  simulateEnhanceMany,
  watchRewardedAd,
} from "@/lib/game";

const STORAGE_KEY = "weapon-breaker:v2";

export default function Home() {
  const [state, setState] = useState<GameState>(() => createInitialState());
  const storageReadyRef = useRef(false);
  const [useProtection, setUseProtection] = useState(true);
  const [useLuckyStone, setUseLuckyStone] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) setState(JSON.parse(saved));
      } catch {
        setState(createInitialState());
      } finally {
        storageReadyRef.current = true;
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (storageReadyRef.current) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  const maxLevel = getMaxLevel();
  const nextLevel = Math.min(state.weapon.level + 1, maxLevel);
  const rule = getEnhanceRule(nextLevel);
  const rank = getWeaponRank(state.weapon.level);
  const economyRows = useMemo(() => getEconomyRows(), []);
  const canUseProtection = rule.protectionRequired > 0 && state.inventory.protectionScrolls >= rule.protectionRequired;
  const expectedReturn = getExpectedAttemptReturn(nextLevel) * 100;

  function apply(result: { state: GameState }) {
    setState(result.state);
  }

  return (
    <main className="min-h-screen overflow-hidden bg-[#080912] text-white">
      <div className="absolute inset-0 -z-0 bg-[radial-gradient(circle_at_top_left,rgba(244,114,182,0.22),transparent_32%),radial-gradient(circle_at_top_right,rgba(56,189,248,0.18),transparent_32%),linear-gradient(180deg,#080912,#111827_55%,#050505)]" />
      <section className="relative z-10 mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex flex-col justify-between gap-4 rounded-3xl border border-white/10 bg-white/8 p-6 shadow-2xl backdrop-blur md:flex-row md:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.35em] text-pink-200">web forge prototype</p>
            <h1 className="mt-2 text-4xl font-black tracking-tight sm:text-6xl">Weapon Breaker</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-300 sm:text-base">
              제련은 초반엔 더 오래 즐길 수 있게 완만하고, 강화가 올라갈수록 성공률이 극단적으로 낮아지고 파괴 위험이 커집니다. 판매 보상은 플레이 감을 위해 +2부터 약간 유리한 기대값으로 재설계했습니다.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-right sm:grid-cols-4 md:min-w-[520px]">
            <Metric label="Gold" value={`${formatGold(state.gold)}G`} accent="text-amber-200" />
            <Metric label="최고 강화" value={`+${state.stats.highestLevel}`} accent="text-fuchsia-200" />
            <Metric label="시도" value={formatGold(state.stats.totalAttempts)} />
            <Metric label="파괴" value={formatGold(state.stats.totalDestroyed)} accent="text-red-200" />
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <section className="rounded-3xl border border-white/10 bg-white/8 p-6 shadow-2xl backdrop-blur">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
              <div className="relative mx-auto flex aspect-square w-56 items-center justify-center rounded-[2rem] border border-white/15 bg-gradient-to-br from-zinc-800 via-zinc-950 to-black shadow-inner">
                <div className="absolute inset-4 rounded-[1.5rem] border border-white/5 bg-[radial-gradient(circle,rgba(255,255,255,0.12),transparent_60%)]" />
                <div className="relative text-center">
                  <div className="text-7xl">⚔️</div>
                  <div className="mt-3 text-5xl font-black">+{state.weapon.level}</div>
                  <div className={`mt-1 text-lg font-bold ${rank.className}`}>{rank.name} 검</div>
                </div>
              </div>

              <div className="flex-1 space-y-4">
                <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">다음 도전</span>
                    <strong className="text-2xl">+{state.weapon.level} → +{nextLevel}</strong>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Small label="비용" value={`${formatGold(rule.cost)}G`} />
                    <Small label="성공" value={rateLabel(rule.successRate + (useLuckyStone && state.inventory.luckyStones > 0 ? 0.05 : 0))} good />
                    <Small label="유지" value={rateLabel(rule.keepRate)} />
                    <Small label="파괴" value={rateLabel(rule.destroyRate)} danger />
                  </div>
                  <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full bg-gradient-to-r from-emerald-400 via-amber-300 to-red-500" style={{ width: `${Math.max(8, rule.successRate * 100)}%` }} />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Toggle
                    checked={useProtection}
                    disabled={!canUseProtection}
                    label={`파괴 방지권 사용 (${rule.protectionRequired}장 필요)`}
                    sub={canUseProtection ? `${state.inventory.protectionScrolls}장 보유` : "수량 부족 또는 저강 구간"}
                    onChange={setUseProtection}
                  />
                  <Toggle
                    checked={useLuckyStone}
                    disabled={state.inventory.luckyStones <= 0}
                    label="행운석 사용 (+5%p)"
                    sub={`${state.inventory.luckyStones}개 보유`}
                    onChange={setUseLuckyStone}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  <ActionButton primary onClick={() => apply(simulateEnhance(state, { useProtection, useLuckyStone }))}>제련하기</ActionButton>
                  <ActionButton onClick={() => apply(simulateEnhanceMany(state, 5, { useProtection, useLuckyStone }))}>+5 도전</ActionButton>
                  <ActionButton onClick={() => apply(simulateEnhanceMany(state, 10, { useProtection, useLuckyStone }))}>+10 도전</ActionButton>
                  <ActionButton onClick={() => apply(sellWeapon(state))}>판매 {formatGold(getSellPrice(state.weapon.level))}G</ActionButton>
                  <ActionButton onClick={() => apply(watchRewardedAd(state))}>광고 보상</ActionButton>
                  <ActionButton onClick={() => apply(buyStarterWeapon(state))}>새 무기</ActionButton>
                </div>
              </div>
            </div>
          </section>

          <section className="grid gap-6 md:grid-cols-2 lg:grid-cols-1">
            <div className="rounded-3xl border border-white/10 bg-white/8 p-6 shadow-2xl backdrop-blur">
              <h2 className="text-xl font-black">인벤토리 & 기대값</h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Metric label="파괴 방지권" value={`${state.inventory.protectionScrolls}장`} accent="text-sky-200" />
                <Metric label="행운석" value={`${state.inventory.luckyStones}개`} accent="text-emerald-200" />
                <Metric label="현재 판매가" value={`${formatGold(getSellPrice(state.weapon.level))}G`} accent="text-amber-200" />
                <Metric label="기본 기대값" value={`${expectedReturn.toFixed(2)}%`} accent="text-pink-200" />
              </div>
              <p className="mt-4 text-xs leading-5 text-zinc-400">
                표시 기대값은 `성공 시 다음 판매가 + 유지 시 현재 판매가`를 `현재 판매가 + 제련비`로 나눈 값입니다. +1 반복 차익은 막고, +2부터는 골드가 너무 빨리 마르지 않게 약간 유리하게 잡았습니다.
              </p>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/8 p-6 shadow-2xl backdrop-blur">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-black">제련 로그</h2>
                <button className="text-xs text-zinc-400 underline hover:text-white" onClick={() => setState(createInitialState())}>초기화</button>
              </div>
              <div className="mt-4 max-h-72 space-y-2 overflow-auto pr-1">
                {state.logs.map((log) => <LogLine key={log.id} log={log} />)}
              </div>
            </div>
          </section>
        </div>

        <section className="rounded-3xl border border-white/10 bg-white/8 p-6 shadow-2xl backdrop-blur">
          <h2 className="text-xl font-black">강화 경제 테이블</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-zinc-400">
                <tr className="border-b border-white/10">
                  <th className="py-3">목표</th>
                  <th>제련비</th>
                  <th>판매가</th>
                  <th>성공</th>
                  <th>유지</th>
                  <th>파괴</th>
                  <th>방지권</th>
                </tr>
              </thead>
              <tbody>
                {economyRows.map((row) => (
                  <tr key={row.level} className="border-b border-white/5 text-zinc-200">
                    <td className="py-3 font-bold">+{row.level}</td>
                    <td>{formatGold(row.cost)}G</td>
                    <td className="text-amber-200">{formatGold(row.sellPrice)}G</td>
                    <td className="text-emerald-200">{rateLabel(row.successRate)}</td>
                    <td>{rateLabel(row.keepRate)}</td>
                    <td className="text-red-200">{rateLabel(row.destroyRate)}</td>
                    <td>{row.protectionRequired}장</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </section>
    </main>
  );
}

function Metric({ label, value, accent = "text-white" }: { label: string; value: string; accent?: string }) {
  return <div className="rounded-2xl border border-white/10 bg-black/25 p-3"><div className="text-xs text-zinc-400">{label}</div><div className={`mt-1 text-lg font-black ${accent}`}>{value}</div></div>;
}

function Small({ label, value, good, danger }: { label: string; value: string; good?: boolean; danger?: boolean }) {
  return <div><div className="text-xs text-zinc-500">{label}</div><div className={`font-black ${good ? "text-emerald-200" : danger ? "text-red-200" : "text-white"}`}>{value}</div></div>;
}

function Toggle({ checked, disabled, label, sub, onChange }: { checked: boolean; disabled: boolean; label: string; sub: string; onChange: (value: boolean) => void }) {
  return <label className={`rounded-2xl border border-white/10 bg-black/20 p-4 ${disabled ? "opacity-45" : "cursor-pointer"}`}><div className="flex gap-3"><input type="checkbox" checked={checked && !disabled} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><div><div className="text-sm font-bold">{label}</div><div className="mt-1 text-xs text-zinc-400">{sub}</div></div></div></label>;
}

function ActionButton({ children, onClick, primary }: { children: React.ReactNode; onClick: () => void; primary?: boolean }) {
  return <button onClick={onClick} className={`rounded-2xl px-4 py-4 text-sm font-black shadow-lg transition hover:-translate-y-0.5 active:translate-y-0 ${primary ? "bg-gradient-to-r from-pink-500 to-amber-400 text-black" : "border border-white/10 bg-white/10 text-white hover:bg-white/15"}`}>{children}</button>;
}

function LogLine({ log }: { log: GameLog }) {
  const color = log.tone === "success" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-100" : log.tone === "danger" ? "border-red-400/30 bg-red-400/10 text-red-100" : log.tone === "gold" ? "border-amber-400/30 bg-amber-400/10 text-amber-100" : "border-white/10 bg-white/5 text-zinc-200";
  return <div className={`rounded-2xl border px-3 py-2 text-sm ${color}`}>{log.text}</div>;
}
