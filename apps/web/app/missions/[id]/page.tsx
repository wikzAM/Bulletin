import Link from "next/link";
import { getMission } from "../../../lib/api";
import { copy } from "../../../lib/copy";
import { WarTable } from "./war-table";

export const dynamic = "force-dynamic";

export default async function MissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const mission = await getMission(decodeURIComponent(id));
  const t = copy.missionPage;

  if (!mission) {
    return (
      <main>
        <p>{t.notFound}</p>
        <Link href="/">{t.back}</Link>
      </main>
    );
  }

  return (
    <main>
      <p>
        <Link href="/">← {t.back}</Link>
      </p>
      <h1>{mission.goal}</h1>
      <p className="muted">
        {mission.repo} · <span className="badge">{copy.missionStatus[mission.status]}</span>
      </p>
      <WarTable missionId={mission.id} units={mission.units} />
    </main>
  );
}
