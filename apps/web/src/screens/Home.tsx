type Props = { userName: string | null; onPlay: () => void; onLogin: () => void; onLogout: () => void };

export function Home({ userName, onPlay, onLogin, onLogout }: Props) {
  return (
    <main className="card home">
      <div className="logo">🎮</div>
      <h1>Game App</h1>
      <p className="muted">বন্ধুদের সাথে অনলাইনে খেলুন, chat করুন, coin জিতুন।</p>

      {userName ? <p>স্বাগতম, <b>{userName}</b>!</p> : null}

      <div className="stack">
        <button className="big" onClick={onPlay}>খেলা শুরু করুন</button>
        {userName
          ? <button className="ghost" onClick={onLogout}>লগআউট</button>
          : <button className="ghost" onClick={onLogin}>লগইন / অ্যাকাউন্ট খুলুন</button>}
      </div>

      <ul className="features">
        <li><span>👥</span> কে অনলাইন আছে দেখুন</li>
        <li><span>💬</span> সবার সাথে chat</li>
        <li><span>🏆</span> গেম শীঘ্রই আসছে</li>
      </ul>
    </main>
  );
}
