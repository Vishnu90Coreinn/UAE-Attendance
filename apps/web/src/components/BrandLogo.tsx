import { useState, type ImgHTMLAttributes } from "react";
import { UPLOADED_LOGO_URL } from "../brandLogo";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { fallback: string };

/** The uploaded company logo, or the built-in icon while none is uploaded. The classes fix its size, so the picture's own never matters. */
export function BrandLogo({ fallback, className = "", ...props }: Props) {
  const [missing, setMissing] = useState(false);
  return (
    <img {...props} src={missing ? fallback : UPLOADED_LOGO_URL} onError={() => setMissing(true)} className={`object-contain ${className}`} />
  );
}
