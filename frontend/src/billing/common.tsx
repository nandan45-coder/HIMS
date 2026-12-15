import { useState } from "react";
import { Badge, Field, Input } from "../components/ui";
import { labels } from "../../../shared/billing";
const format = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
export const amount = (value: string) => format.format(Number(value));
export function Status({ value }: { value: keyof typeof labels }) {
  const tones = {
    PAID: "teal",
    UNPAID: "gray",
    PARTIALLY_PAID: "blue",
    VERIFICATION_REQUIRED: "amber",
    VERIFIED: "teal",
    REJECTED: "red",
  } as const;
  return <Badge tone={tones[value]}>{labels[value]}</Badge>;
}
export function Upload({ qr = false }: { qr?: boolean }) {
  const [error, set] = useState("");
  return (
    <div>
      <Field
        label={
          qr ? "Static UPI QR (optional)" : "Transfer screenshot (optional)"
        }
      >
        <Input
          name="image"
          type="file"
          className="p-2 file:mr-3 file:font-semibold file:text-sea"
          accept="image/png,image/jpeg"
          onChange={(e) => {
            const file = e.target.files?.[0];
            const msg =
              file && file.size > 5 * 1024 * 1024
                ? "Choose an image up to 5 MB."
                : "";
            e.target.setCustomValidity(msg);
            set(msg);
          }}
        />
      </Field>
      <p className="mt-1 text-xs text-muted">
        {error || "PNG or JPEG up to 5 MB. Use fictional data only."}
      </p>
    </div>
  );
}
export async function readImage(form: FormData, qr = false) {
  const file = form.get("image");
  if (!(file instanceof File) || !file.size) return null;
  if (
    !["image/png", "image/jpeg"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw Error("Select a PNG or JPEG up to 5 MB.");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error("The image could not be read.");
  });
  try {
    const canvas = document.createElement("canvas"),
      ctx = canvas.getContext("2d")!;
    for (
      let limit = qr ? 1024 : 1600;
      limit >= 320;
      limit = Math.floor(limit * 0.8)
    ) {
      const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/png");
      if (data.length < 685000) return data;
    }
    throw Error("Use a smaller image.");
  } finally {
    bitmap.close();
  }
}
