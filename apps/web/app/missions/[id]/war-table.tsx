"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import type { BulletinEvent } from "@bulletin/core";
import { subscribeEvents, type ConnectionState } from "../../../lib/api";
import { copy, LANE_LABELS, STATUS_LABELS } from "../../../lib/copy";
import type { PlannedUnit } from "../../../lib/types";
import { applyEvent, describeEvent, initialState, type UnitCard } from "../../../lib/war-table";

const t = copy.missionPage;

function TaskCard({ unit }: { unit: UnitCard }) {
  const status = STATUS_LABELS[unit.status];
  return (
    <article className={`card status-${unit.status}${unit.started ? "" : " dim"}`} aria-label={unit.title}>
      <h4>{unit.title}</h4>
      <div className="status">
        <span aria-hidden="true">{status.icon}</span> {status.label}
      </div>
      <dl>
        <dt>{t.stage}</dt>
        <dd>{LANE_LABELS[unit.lane]}</dd>
        <dt>{t.attempts}</dt>
        <dd>{unit.attempts}</dd>
        <dt>{t.spent}</dt>
        <dd>{Number(unit.spent_cents.toFixed(2))}¢</dd>
        {unit.last_reason && (
          <>
            <dt>{t.lastReason}</dt>
            <dd>{unit.last_reason}</dd>
          </>
        )}
      </dl>
    </article>
  );
}

export function WarTable({ missionId, units }: { missionId: string; units: PlannedUnit[] }) {
  const [state, dispatch] = useReducer(applyEvent, units, initialState);
  const [connection, setConnection] = useState<ConnectionState>("connecting");

  useEffect(
    () => subscribeEvents(missionId, { onEvent: (e: BulletinEvent) => dispatch(e), onState: setConnection }),
    [missionId],
  );

  const waves = useMemo(() => {
    const byWave = new Map<number, UnitCard[]>();
    for (const id of state.order) {
      const unit = state.units[id];
      if (!unit) continue;
      byWave.set(unit.wave, [...(byWave.get(unit.wave) ?? []), unit]);
    }
    return [...byWave.entries()].sort(([a], [b]) => a - b);
  }, [state.order, state.units]);

  const titles = useMemo(
    () => Object.fromEntries(Object.values(state.units).map((u) => [u.id, u.title])),
    [state.units],
  );

  return (
    <div className="mission-layout">
      <section>
        <h2>
          {t.tasks} <span className="badge">{state.finished ? t.finished : t.connection[connection]}</span>
        </h2>
        <div className="waves">
          {waves.map(([wave, cards]) => (
            <div className="wave" key={wave}>
              <h3>{wave === 0 ? t.unplanned : t.batch(wave)}</h3>
              <div className="cards">
                {cards.map((unit) => (
                  <TaskCard key={unit.id} unit={unit} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2>{t.activity}</h2>
        {state.feed.length === 0 ? (
          <p className="muted">{t.activityEmpty}</p>
        ) : (
          <ol className="feed" aria-live="polite">
            {[...state.feed].reverse().map((item) => (
              <li key={item.id}>
                <time dateTime={item.ts}>{new Date(item.ts).toLocaleTimeString("en-US")}</time>
                {describeEvent(item, titles)}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
