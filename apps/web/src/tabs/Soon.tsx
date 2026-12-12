// Event and Task tabs: placeholders for now. Daily things reset at Dhaka midnight (see dhaka.ts).
import { msUntilDhakaMidnight } from "../dhaka";
import { bn } from "../bn";

function resetIn() {
  const m = Math.floor(msUntilDhakaMidnight() / 60000);
  return `${bn(Math.floor(m / 60))} ঘণ্টা ${bn(m % 60)} মিনিট`;
}

export function EventTab() {
  return (
    <div className="stack page">
      <h2 className="section-title">ইভেন্ট</h2>
      <div className="promo-card gift">
        <span className="promo-art">🎁</span>
        <div><b>দৈনিক উপহার</b><span className="small">প্রতিদিন নতুন উপহার · শীঘ্রই আসছে</span></div>
      </div>
      <div className="promo-card tour">
        <span className="promo-art">🏆</span>
        <div><b>লুডো টুর্নামেন্ট</b><span className="small">বড় পুরস্কারের খেলা · শীঘ্রই আসছে</span></div>
      </div>
    </div>
  );
}

const TASKS = [
  { icon: "🎲", text: "আজ ৩টা লুডো খেলুন", reward: 20 },
  { icon: "🏆", text: "১টা খেলা জিতুন", reward: 30 },
  { icon: "🤝", text: "একজন নতুন বন্ধু বানান", reward: 10 },
];

export function TaskTab() {
  return (
    <div className="stack page">
      <h2 className="section-title">আজকের টাস্ক</h2>
      <p className="muted small">নতুন টাস্ক আসবে {resetIn()} পরে</p>
      {TASKS.map((t) => (
        <div key={t.text} className="task-row">
          <span className="recent-art">{t.icon}</span>
          <span className="recent-info"><b>{t.text}</b><span className="small muted">শীঘ্রই চালু হবে</span></span>
          <span className="reward">🪙 {bn(t.reward)}</span>
        </div>
      ))}
    </div>
  );
}
