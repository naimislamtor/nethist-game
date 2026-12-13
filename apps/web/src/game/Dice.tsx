// A 3D-looking die that tumbles while rolling.
import { useEffect, useState } from "react";
import { t } from "../i18n";

const PIPS: Record<number, number[]> = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};

type Props = { value: number | null; rolling: boolean; color: string; active: boolean; onClick?: () => void };

export function Dice({ value, rolling, color, active, onClick }: Props) {
  const [face, setFace] = useState(value ?? 6);
  useEffect(() => {
    if (!rolling) { if (value) setFace(value); return; }
    const t = setInterval(() => setFace(1 + Math.floor(Math.random() * 6)), 70);
    return () => clearInterval(t);
  }, [rolling, value]);

  return (
    <button type="button" className={`die ${rolling ? "rolling" : ""} ${active ? "active" : ""}`} onClick={onClick}
      disabled={!onClick} style={{ ["--pip" as string]: color }} aria-label={value ? t("Dice {n}", { n: value }) : t("Dice")}>
      <span className="face">
        {Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[face].includes(i) ? "on" : ""} />)}
      </span>
    </button>
  );
}
