import { TokenRow } from "../game/Room";

type Props = { userName: string | null; onPlay: () => void; onLogin: () => void; onLogout: () => void };

export function Home({ userName, onPlay, onLogin, onLogout }: Props) {
  return (
    <main className="screen home">
      <div className="hero">
        <TokenRow />
        <h1 className="title">লুডো <span>অনলাইন</span></h1>
        <p className="muted">বন্ধু আর পরিবারের সাথে খেলুন, যেকোনো জায়গা থেকে</p>
      </div>

      {userName && <div className="welcome">👋 স্বাগতম, <b>{userName}</b></div>}

      <div className="stack">
        <button className="btn primary big" onClick={onPlay}>▶ খেলা শুরু করুন</button>
        {userName
          ? <button className="btn glass" onClick={onLogout}>লগআউট</button>
          : <button className="btn glass" onClick={onLogin}>লগইন / অ্যাকাউন্ট খুলুন</button>}
      </div>

      <div className="feature-grid">
        <div><span>👥</span>বন্ধুর সাথে রুম কোডে</div>
        <div><span>🤖</span>একা Bot-এর সাথে</div>
        <div><span>👨‍👩‍👧</span>পারিবারিক নিয়ম</div>
        <div><span>💬</span>Lobby-তে chat</div>
      </div>
    </main>
  );
}
