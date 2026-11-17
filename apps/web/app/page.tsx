import Link from "next/link";
import { listMissions } from "../lib/api";
import { copy } from "../lib/copy";

export const dynamic = "force-dynamic";

export default async function Home() {
  const missions = await listMissions();
  const t = copy.missionList;

  return (
    <main>
      <h1>{t.title}</h1>
      {missions.length === 0 ? (
        <p className="muted">{t.empty}</p>
      ) : (
        <table className="missions">
          <thead>
            <tr>
              <th>{t.goal}</th>
              <th>{t.status}</th>
              <th>{t.progress}</th>
              <th>{t.started}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {missions.map((m) => (
              <tr key={m.id}>
                <td>{m.goal}</td>
                <td>
                  <span className="badge">{copy.missionStatus[m.status]}</span>
                </td>
                <td>
                  {m.units_done} / {m.units_total}
                </td>
                <td>
                  <time dateTime={m.created_at}>{new Date(m.created_at).toLocaleString("en-US")}</time>
                </td>
                <td>
                  <Link href={`/missions/${encodeURIComponent(m.id)}`}>{t.open}</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
