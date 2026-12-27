import type { CartItem } from "../lib/types";
import { LinkIcon } from "./icons";
import { usePhoto } from "./usePhoto";
import "./photo.css";

/** La foto del prodotto, o un segnaposto. È decorativa: il nome è sempre scritto accanto. */
function Photo({ item }: { item: CartItem }) {
  const url = usePhoto(item);
  return (
    <span className="cart-pic">
      {url ? <img src={url} alt="" draggable={false} /> : <LinkIcon size={24} />}
    </span>
  );
}

export default Photo;
