import { copy } from "../lib/copy";

export default function Home() {
  return (
    <main>
      <h1>{copy.missionList.title}</h1>
      <p className="muted">{copy.missionList.empty}</p>
    </main>
  );
}
