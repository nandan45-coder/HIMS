import { PNG } from "pngjs";
import jsQR from "jsqr";

// Decode and re-encode bounded PNGs. Never serve the sender's original bytes.
export function cleanImage(value: string, upiId?: string) {
  try {
    const bytes = Buffer.from(
      value.slice("data:image/png;base64,".length),
      "base64",
    );
    const limit = upiId ? 1024 : 1600;
    if (
      bytes.length > 524288 ||
      bytes.readUInt32BE(16) > limit ||
      bytes.readUInt32BE(20) > limit ||
      bytes[28] !== 0
    )
      return null;
    const decoded = PNG.sync.read(bytes, { checkCRC: true });
    const { data, width, height } = decoded;
    if (upiId) {
      const result = jsQR.default(new Uint8ClampedArray(data), width, height);
      if (!result) return null;
      const uri = new URL(result.data);
      const targets = uri.searchParams.getAll("pa");
      if (
        uri.protocol !== "upi:" ||
        uri.host !== "pay" ||
        uri.username ||
        uri.password ||
        uri.pathname ||
        uri.hash ||
        targets.length !== 1 ||
        targets[0]?.toLowerCase() !== upiId.toLowerCase() ||
        [...uri.searchParams.keys()].some(
          (k) => k !== k.toLowerCase() || ["am", "mam"].includes(k),
        )
      )
        return null;
    }
    const png = PNG.sync.write(decoded);
    return png.length <= 524288
      ? "data:image/png;base64," + png.toString("base64")
      : null;
  } catch {
    return null;
  }
}
