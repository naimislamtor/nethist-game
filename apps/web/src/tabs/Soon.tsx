// Event and Task tabs: placeholders for now. Daily things reset at Dhaka midnight (see dhaka.ts).
import { msUntilDhakaMidnight } from "../dhaka";
import { bn } from "../bn";
import { t } from "../i18n";

function resetIn() {
  const m = Math.floor(msUntilDhakaMidnight() / 60000);
  return t("{h} h {m} min", { h: Math.floor(m / 60), m: m % 60 });
}

export function EventTab() {
  return (
    <div className="stack page">
      <h2 className="section-title">{t("Events")}</h2>
      <div className="promo-card gift">
        <span className="promo-art">🎁</span>
        <div><b>{t("Daily gift")}</b><span className="small">{t("A new gift every day · coming soon")}</span></div>
      </div>
      <div className="promo-card tour">
        <span className="promo-art">🏆</span>
        <div><b>{t("Ludo tournament")}</b><span className="small">{t("Big prize games · coming soon")}</span></div>
      </div>
    </div>
  );
}

const TASKS = [
  { icon: "🎲", text: t("Play 3 Ludo games today"), reward: 20 },
  { icon: "🏆", text: t("Win 1 game"), reward: 30 },
  { icon: "🤝", text: t("Make a new friend"), reward: 10 },
];

export function TaskTab() {
  return (
    <div className="stack page">
      <h2 className="section-title">{t("Today's tasks")}</h2>
      <p className="muted small">{t("New tasks in {time}", { time: resetIn() })}</p>
      {TASKS.map((task) => (
        <div key={task.text} className="task-row">
          <span className="recent-art">{task.icon}</span>
          <span className="recent-info"><b>{task.text}</b><span className="small muted">{t("Coming soon")}</span></span>
          <span className="reward">🪙 {bn(task.reward)}</span>
        </div>
      ))}
    </div>
  );
}
