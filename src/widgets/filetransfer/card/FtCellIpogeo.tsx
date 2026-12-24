import { useFtCell } from "./useFtCell";
import "./ftCell.css";
import "./FtCellIpogeo.css";

/** 1×1 di Ipogeo (Tema Ipogeo.html, "filetransfer"): lo stato in grande in gotico, sotto quanti file. */
function FtCellIpogeo() {
  const d = useFtCell();
  return (
    <article className={`widget ftc ftc-i${d.onlineClass}`} aria-label={d.ariaLabel} title={d.errorTitle}>
      <span className="ftc-title">File transfer</span>
      <span className="ftc-num">{d.statusLabel}</span>
      <span className="ftc-i-count">
        <span className="ftc-dot" aria-hidden="true" />
        {d.failed ? "errore" : `${d.count} ${d.text.count}`}
      </span>
    </article>
  );
}

export default FtCellIpogeo;
